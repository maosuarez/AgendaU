"""Elective recommendations and credit-target combinations (openspec add-elective-explorer / unify-subjects-week-and-discovery).

Stateless: everything about the student's current schedule arrives in the
request and is used only to build the response. Nothing here logs request data.

Candidates: when no curated program list is chosen, offered subjects outside
the user's saved study plan with no published prerequisites, not passed and not
already in the Generator selection. By default only subjects that fit at least
one valid combination of the current selection and blocked time are
recommended; with ``only_fitting=False`` the others follow, with their verdict
(openspec study-plan-admin-and-passed-subjects). Subjects passed in the user's
saved plan or recorded as extra passed subjects count as passed.
"""
from __future__ import annotations

import time as clock
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Set, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session, selectinload

from app import subject_search
from app.curricula import item_keys, name_key
from app.models.curriculum import KIND_SUBJECT, Curriculum, CurriculumSemester
from app.models.profile_curriculum import ProfileCurriculum
from app.models.program import Program
from app.routers.fit import GroupInfo, TermCatalog, build_fit_context, term_catalog
from app.scheduling import WEEKDAYS, Meeting, Option, build_options
from app.scheduling.fit import CONFLICTS, FITS, MAX_BASE_STATES, PENDING
from app.schemas.electives import ElectiveRequest, ProgramInfo, Recommendation, SuggestedGroup

OPEN_NOTICE = (
    "No elective list is loaded for this program: these subjects fit your week, "
    "but whether they count as electives is not verified."
)
NO_PROGRAM_NOTICE = (
    "Choose your study plan in Profile to hide your program's subjects. "
    "These prerequisite-free subjects fit your week, though elective eligibility is not verified."
)
STUDY_PLAN_NOTICE = (
    "Showing prerequisite-free subjects outside your study plan that fit your week; "
    "confirm elective eligibility with your program."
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
    options: List[Option]          # fitting options, fewest new days first (empty when not fitting)
    new_days: List[int]            # of the best option
    verdict: str = FITS


@dataclass
class Context:
    term_code: str
    program: Optional[Program]  # the requested program, even when its list is empty
    open_mode: bool
    candidates: List[Candidate]    # ranked
    excluded: Dict[str, int]
    missing_credits: Optional[int]
    selected_days: Set[int]
    study_plan: Optional[str] = None
    base_ok: bool = True
    base_states: List[Tuple[int, Tuple[Meeting, ...], Tuple]] = field(default_factory=lambda: [(0, (), ())])


def _days(option: Option) -> Set[int]:
    return {m.weekday for m in option.meetings}


def _credit_key(credits: Optional[int], missing: Optional[int]) -> Tuple[int, int]:
    if credits is None:
        return (2, 0)
    if missing is None:
        return (0, 0)
    return (0, missing - credits) if credits <= missing else (1, credits - missing)


def _has_prerequisites(doc: subject_search.SubjectDoc) -> bool:
    return bool((doc.prerequisites and doc.prerequisites.strip()) or doc.prerequisite_codes)


@dataclass
class ProfilePlan:
    label: Optional[str] = None
    codes: Set[str] = field(default_factory=set)   # catalog codes of the plan's subjects
    names: Set[str] = field(default_factory=set)   # folded names of the plan's subjects
    passed: Set[str] = field(default_factory=set)  # passed plan codes and extra passed subjects


def _profile_plan(db: Session, user_id: Optional[int]) -> ProfilePlan:
    if user_id is None:
        return ProfilePlan()
    pc = db.query(ProfileCurriculum).filter(ProfileCurriculum.profile_id == user_id).first()
    if pc is None:
        return ProfilePlan()
    out = ProfilePlan(passed={e["catalog_code"] for e in (pc.extra_subjects or []) if e.get("catalog_code")})
    curriculum = (
        db.query(Curriculum)
        .options(selectinload(Curriculum.semesters).selectinload(CurriculumSemester.items))
        .filter(Curriculum.program_code == pc.program_code, Curriculum.version == pc.version)
        .first()
    )
    if curriculum is None:
        return out
    keys = item_keys(curriculum)
    passed_keys = set(pc.passed_keys or [])
    for sem in curriculum.semesters:
        for item in sem.items:
            if item.catalog_code and keys[item.id] in passed_keys:
                out.passed.add(item.catalog_code)
            if item.kind == KIND_SUBJECT:
                if item.catalog_code:
                    out.codes.add(item.catalog_code)
                out.names.add(name_key(item.name))
    out.label = f"{curriculum.program_name} · {curriculum.version}"
    return out


_VERDICT_ORDER = {FITS: 0, PENDING: 1, CONFLICTS: 2}


def _categories(doc: subject_search.SubjectDoc, allowed: Optional[Dict[str, List[str]]]) -> List[str]:
    cats: List[str] = []
    if allowed is not None:
        for c in (doc.catalog_codes or ((doc.catalog_code,) if doc.catalog_code else ())):
            for cat in allowed.get(c, ()):
                if cat not in cats:
                    cats.append(cat)
    return cats


def build_context(
    db: Session,
    term_id: int,
    term_code: str,
    req: ElectiveRequest,
    user_id: Optional[int] = None,
) -> Context:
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

    profile_plan = _profile_plan(db, user_id)
    use_plan = open_mode and req.program is None
    study_plan_label = profile_plan.label if use_plan else None
    plan_codes = profile_plan.codes if use_plan else set()
    plan_names = profile_plan.names if use_plan else set()

    catalog: TermCatalog = term_catalog(db, term_id)
    index = subject_search.term_index(db, term_id)
    ctx, selected_subjects = build_fit_context(catalog, req.courses, req.selected_codes, req.freetime)
    base_ok, base_states = ctx.base_states()
    selected_days = {m.weekday for m in base_states[0][1]} if base_states else set()
    passed = {c.strip() for c in req.passed_codes if c.strip()} | profile_plan.passed

    pool = []
    excluded = {"conflicts": 0, "pending": 0, "passed": 0}
    for doc in index.docs:
        if doc.subject_id not in catalog.by_subject or doc.subject_id in selected_subjects:
            continue
        doc_codes = doc.catalog_codes or ((doc.catalog_code,) if doc.catalog_code else ())
        if allowed is not None:
            if not any(c in allowed for c in doc_codes):
                continue
        else:
            if any(c in plan_codes for c in doc_codes) or doc.normalized_name in plan_names:
                continue
            if _has_prerequisites(doc):
                continue
        if any(c in passed for c in doc_codes):
            excluded["passed"] += 1
            continue
        pool.append(doc)

    theme: Dict[int, subject_search.Hit] = {}
    if subject_search.query_terms(req.interests):
        theme = {h.doc.subject_id: h for h in index.search(q=req.interests, only=[d.subject_id for d in pool], match_all=False)}

    candidates: List[Candidate] = []
    for doc in pool:
        hit = theme.get(doc.subject_id)
        verdict = ctx.evaluate_subject(catalog.by_subject[doc.subject_id])
        options: List[Option] = []
        outcome = verdict.verdict
        if outcome == FITS:
            usable = [v.group for v in verdict.groups if v.verdict == FITS]
            options = [o for o in build_options(str(doc.subject_id), usable) if ctx.option_fits(o)]
            if not options:
                outcome = CONFLICTS
        if outcome != FITS:
            if req.only_fitting:
                excluded["conflicts" if outcome == CONFLICTS else "pending"] += 1
                continue
            candidates.append(Candidate(
                doc=doc, categories=_categories(doc, allowed), theme_score=hit.score if hit else 0,
                theme_reasons=hit.reasons if hit else (), options=[], new_days=[], verdict=outcome,
            ))
            continue

        def _min_new_days(opt: Option) -> Set[int]:
            opt_days = _days(opt)
            best: Optional[Set[int]] = None
            for mask, mtgs, _ in base_states:
                if not opt.conflicts_with(mask, mtgs):
                    diff = opt_days - {m.weekday for m in mtgs}
                    if best is None or len(diff) < len(best):
                        best = diff
            return best if best is not None else (opt_days - selected_days)

        options.sort(key=lambda o: (len(_min_new_days(o)), [g.code for g in o.groups]))
        candidates.append(Candidate(
            doc=doc,
            categories=_categories(doc, allowed),
            theme_score=hit.score if hit else 0,
            theme_reasons=hit.reasons if hit else (),
            options=options,
            new_days=sorted(_min_new_days(options[0])),
        ))
    candidates.sort(key=lambda c: (
        _VERDICT_ORDER.get(c.verdict, 3), -c.theme_score, len(c.new_days), _credit_key(c.doc.credits, req.missing_credits), c.doc.name.casefold(),
    ))
    return Context(
        term_code, program, open_mode, candidates, excluded, req.missing_credits,
        selected_days, study_plan=study_plan_label, base_ok=base_ok, base_states=base_states,
    )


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


def recommendation(c: Candidate, option: Optional[Option], base_days: Set[int], missing: Optional[int]) -> Recommendation:
    new_days = sorted(_days(option) - base_days) if option is not None else []
    if c.verdict == FITS:
        reasons = ["Fits your week"]
    elif c.verdict == PENDING:
        reasons = ["No scheduled time yet"]
    else:
        reasons = ["Clashes with your week"]
    if c.theme_score:
        reasons.append("Matches your interests in its " + ", ".join(FIELD_TEXT[f] for f in c.theme_reasons))
    if c.categories:
        reasons.append("Counts in " + ", ".join(c.categories))
    if option is not None:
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
        new_days=[WEEKDAYS[d] for d in new_days], reasons=reasons, verdict=c.verdict,
        groups=[_group_out(g) for g in option.groups] if option is not None else [],
    )


def combinations(ctx: Context, target: int) -> Tuple[List[List[Tuple[Candidate, Option]]], bool]:
    """Conflict-free sets of fitting candidates totalling target..target+2 credits."""
    if not ctx.base_ok:
        return [], False
    pool = [
        c for c in ctx.candidates
        if c.verdict == FITS and c.doc.credits is not None and c.doc.credits <= target + CREDIT_SLACK
    ]
    truncated = len(pool) > MAX_CANDIDATES
    pool = pool[:MAX_CANDIDATES]
    deadline = clock.monotonic() + TIME_BUDGET
    found: List[List[Tuple[Candidate, Option]]] = []
    initial_bases: List[Tuple[int, Tuple[Meeting, ...]]] = [(m, mtgs) for m, mtgs, _ in ctx.base_states] or [(0, ())]

    def walk(
        start: int,
        chosen: List[Tuple[Candidate, Option]],
        total: int,
        bases: List[Tuple[int, Tuple[Meeting, ...]]],
    ) -> bool:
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
            chosen_opt: Optional[Option] = None
            next_bases: List[Tuple[int, Tuple[Meeting, ...]]] = []
            for option in c.options:
                compat = [
                    (m | option.mask, mtgs + option.meetings)
                    for m, mtgs in bases
                    if not option.conflicts_with(m, mtgs)
                ]
                if compat:
                    chosen_opt = option
                    next_bases = compat[:MAX_BASE_STATES]
                    break
            if chosen_opt is None:
                continue
            chosen.append((c, chosen_opt))
            go_on = walk(i + 1, chosen, total + c.doc.credits, next_bases)
            chosen.pop()
            if not go_on:
                return False
        return True

    completed = walk(0, [], 0, initial_bases)
    found.sort(key=lambda s: (
        sum(c.doc.credits for c, _ in s) - target,
        len(set().union(*(_days(o) for _, o in s)) - ctx.selected_days),
    ))
    return found, truncated or not completed


def ranked_page(items: Sequence, page: int, page_size: int) -> Sequence:
    start = (page - 1) * page_size
    return items[start:start + page_size]
