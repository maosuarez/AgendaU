"""Elective recommendations and credit-target combinations (openspec add-elective-explorer).

Stateless: everything about the student arrives in the request and is used
only to build the response. Nothing here logs request data.

Candidates: subjects of the program list (or category), offered in the term,
not passed and not already selected. Only subjects that fit the selection and
the blocked time are recommended. Order: theme match of the interests (topic
search score, any interest word counts), then fewer extra days on campus, then credit fit.
"""
from __future__ import annotations

import time as clock
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Set, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session, selectinload

from app import subject_search
from app.models.program import Program
from app.routers.fit import GroupInfo, TermCatalog, term_catalog
from app.scheduling import WEEKDAYS, Option, blocked_meetings, build_options
from app.scheduling.fit import CONFLICTS, FITS, FitContext
from app.schemas.electives import ElectiveRequest, ProgramInfo, Recommendation, SuggestedGroup

OPEN_NOTICE = (
    "No elective list is loaded for this program: these subjects fit your week, "
    "but whether they count as electives is not verified."
)
NO_PROGRAM_NOTICE = (
    "Choose your program to see only electives that count for it. These subjects fit "
    "your week, but whether they count as electives is not verified."
)
LIST_NOTICE = "Check prerequisites and your program's rules before enrolling; this list is a guide."

# Combination caps (design decision 5).
MAX_CANDIDATES = 30
MAX_SET_SIZE = 4
MAX_PROPOSALS = 10
TIME_BUDGET = 2.0  # seconds
CREDIT_SLACK = 2

FIELD_TEXT = {"name": "name", "keyword": "keywords", "area": "area", "attribute": "attributes", "description": "description"}


@dataclass
class Candidate:
    doc: subject_search.SubjectDoc
    categories: List[str]
    theme_score: int
    theme_reasons: Tuple[str, ...]
    options: List[Option]          # fitting options, fewest new days first
    new_days: List[int]            # of the best option


@dataclass
class Context:
    term_code: str
    program: Optional[Program]  # the requested program, even when its list is empty
    open_mode: bool
    candidates: List[Candidate]    # ranked
    excluded: Dict[str, int]
    missing_credits: Optional[int]
    selected_days: Set[int]


def _days(option: Option) -> Set[int]:
    return {m.weekday for m in option.meetings}


def _credit_key(credits: Optional[int], missing: Optional[int]) -> Tuple[int, int]:
    if credits is None:
        return (2, 0)
    if missing is None:
        return (0, 0)
    return (0, missing - credits) if credits <= missing else (1, credits - missing)


def build_context(db: Session, term_id: int, term_code: str, req: ElectiveRequest) -> Context:
    program = None
    allowed: Optional[Dict[str, List[str]]] = None   # catalog code -> categories
    if req.program:
        program = (
            db.query(Program).options(selectinload(Program.electives)).filter(Program.code == req.program).first()
        )
        if program is None:
            raise HTTPException(status_code=404, detail="Program not found")
        rows = [e for e in program.electives if req.category is None or e.category == req.category]
        if req.category is not None and not any(c["name"] == req.category for c in program.categories):
            raise HTTPException(status_code=404, detail="Category not found in this program")
        if rows:
            allowed = {}
            for e in rows:
                allowed.setdefault(e.catalog_code, []).append(e.category)
    open_mode = allowed is None

    catalog: TermCatalog = term_catalog(db, term_id)
    index = subject_search.term_index(db, term_id)
    selected_codes = list(dict.fromkeys(req.selected_codes))
    selected = [catalog.by_code[c] for c in selected_codes if c in catalog.by_code]
    selected_subjects = {g.subject for g in selected}
    selected_days = {m.weekday for g in selected for m in g.meetings if m.scheduled}
    ctx = FitContext(selected, blocked_meetings(req.freetime or {}))
    passed = {c.strip() for c in req.passed_codes if c.strip()}

    pool = []
    excluded = {"conflicts": 0, "pending": 0, "passed": 0}
    for doc in index.docs:
        if doc.subject_id not in catalog.by_subject or doc.subject_id in selected_subjects:
            continue
        if allowed is not None and doc.catalog_code not in allowed:
            continue
        if doc.catalog_code and doc.catalog_code in passed:
            excluded["passed"] += 1
            continue
        pool.append(doc)

    theme: Dict[int, subject_search.Hit] = {}
    if subject_search.query_terms(req.interests):
        theme = {h.doc.subject_id: h for h in index.search(q=req.interests, only=[d.subject_id for d in pool], match_all=False)}

    candidates: List[Candidate] = []
    for doc in pool:
        verdict = ctx.evaluate_subject(catalog.by_subject[doc.subject_id])
        if verdict.verdict != FITS:
            excluded["conflicts" if verdict.verdict == CONFLICTS else "pending"] += 1
            continue
        usable = [v.group for v in verdict.groups if v.verdict == FITS]
        options = build_options(str(doc.subject_id), usable)
        options.sort(key=lambda o: (len(_days(o) - selected_days), [g.code for g in o.groups]))
        hit = theme.get(doc.subject_id)
        candidates.append(Candidate(
            doc=doc,
            categories=list(allowed.get(doc.catalog_code, [])) if allowed is not None else [],
            theme_score=hit.score if hit else 0,
            theme_reasons=hit.reasons if hit else (),
            options=options,
            new_days=sorted(_days(options[0]) - selected_days),
        ))
    candidates.sort(key=lambda c: (
        -c.theme_score, len(c.new_days), _credit_key(c.doc.credits, req.missing_credits), c.doc.name.casefold(),
    ))
    return Context(term_code, program, open_mode, candidates, excluded, req.missing_credits, selected_days)


def program_info(p: Optional[Program]) -> Optional[ProgramInfo]:
    if p is None:
        return None
    return ProgramInfo(code=p.code, name=p.name, version=p.version, imported_at=p.imported_at)


def _group_out(g) -> SuggestedGroup:
    info: GroupInfo = g.payload
    return SuggestedGroup(
        course_id=info.course_id, code=info.code, component=info.component, section=info.section,
        teacher_name=info.teacher_name, schedules=list(info.blocks),
    )


def recommendation(c: Candidate, option: Option, base_days: Set[int], missing: Optional[int]) -> Recommendation:
    new_days = sorted(_days(option) - base_days)
    reasons = ["Fits your week"]
    if c.theme_score:
        reasons.append("Matches your interests in its " + ", ".join(FIELD_TEXT[f] for f in c.theme_reasons))
    if c.categories:
        reasons.append("Counts in " + ", ".join(c.categories))
    if new_days:
        names = ", ".join(WEEKDAYS[d] for d in new_days)
        reasons.append(f"Adds {len(new_days)} day{'s' if len(new_days) > 1 else ''} on campus ({names})")
    else:
        reasons.append("No extra days on campus")
    credits = c.doc.credits
    if credits is None:
        reasons.append("Credits unknown")
    elif missing is not None:
        reasons.append(f"{credits} credits (you need {missing})")
    else:
        reasons.append(f"{credits} credits")
    return Recommendation(
        subject_id=c.doc.subject_id, name=c.doc.name, catalog_code=c.doc.catalog_code, credits=credits,
        categories=c.categories, prerequisites=c.doc.prerequisites, theme_score=c.theme_score,
        new_days=[WEEKDAYS[d] for d in new_days], reasons=reasons,
        groups=[_group_out(g) for g in option.groups],
    )


def combinations(ctx: Context, target: int) -> Tuple[List[List[Tuple[Candidate, Option]]], bool]:
    """Conflict-free sets of fitting candidates totalling target..target+2 credits.

    Depth-first over the best-ranked candidates with known credits; within a
    set, each subject takes its first option that does not clash with the
    others. Stops at the caps; returns (sets, truncated).
    """
    pool = [c for c in ctx.candidates if c.doc.credits is not None and c.doc.credits <= target + CREDIT_SLACK]
    truncated = len(pool) > MAX_CANDIDATES
    pool = pool[:MAX_CANDIDATES]
    deadline = clock.monotonic() + TIME_BUDGET
    found: List[List[Tuple[Candidate, Option]]] = []

    def walk(start: int, chosen: List[Tuple[Candidate, Option]], total: int, mask: int, meetings: tuple) -> bool:
        """False when a cap stops the search."""
        if target <= total <= target + CREDIT_SLACK:
            found.append(list(chosen))
            return len(found) < MAX_PROPOSALS
        if len(chosen) >= MAX_SET_SIZE:
            return True
        for i in range(start, len(pool)):
            if clock.monotonic() > deadline:
                return False
            c = pool[i]
            if total + c.doc.credits > target + CREDIT_SLACK:
                continue
            option = next((o for o in c.options if not o.conflicts_with(mask, meetings)), None)
            if option is None:
                continue
            chosen.append((c, option))
            go_on = walk(i + 1, chosen, total + c.doc.credits, mask | option.mask, meetings + option.meetings)
            chosen.pop()
            if not go_on:
                return False
        return True

    completed = walk(0, [], 0, 0, ())
    found.sort(key=lambda s: (
        sum(c.doc.credits for c, _ in s) - target,
        len(set().union(*(_days(o) for _, o in s)) - ctx.selected_days),
    ))
    return found, truncated or not completed


def ranked_page(items: Sequence, page: int, page_size: int) -> Sequence:
    start = (page - 1) * page_size
    return items[start:start + page_size]
