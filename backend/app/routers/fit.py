"""POST /catalog/fit: which subjects and groups fit around a selection.

Openspec change add-fit-filter (capability schedule-fit). Verdicts come from
the same conflict rules as schedule generation (app/scheduling). The term's
groups and meetings are cached in memory per process and reloaded when a
cheap fingerprint of the term's catalog changes, or after FIT_CACHE_TTL.
"""
import logging
import threading
import time as clock
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Set, Tuple

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app import subject_search
from app.auth import get_current_user
from app.catalog import resolve_term
from app.database import get_db
from app.models.course import Course
from app.models.course_schedule import CourseSchedule
from app.models.profile import Profile
from app.models.schedule_instructor import ScheduleInstructor
from app.models.subject import Subject
from app.models.teacher import Teacher
from app.scheduling import WEEKDAYS, Group, Meeting, Option, blocked_meetings, build_options, parse_weekday, to_minutes
from app.scheduling.fit import CONFLICTS, FITS, PENDING, Clash, FitContext, GroupVerdict
from app.schemas.fit import (
    BlockOut, ClashOut, FitRequest, FitResponse, GeneratorCourseFilter, GroupFit, SelectedGroupOut, SubjectFit,
)
from app.text_search import fold, subject_name_key

logger = logging.getLogger("app")

FIT_CACHE_TTL = 300  # seconds; the fingerprint catches most changes sooner


@dataclass(frozen=True)
class GroupInfo:
    course_id: int
    code: int
    subject_id: int
    subject: str
    catalog_code: Optional[str]
    component: Optional[str]
    section: Optional[str]
    teacher_name: Optional[str]
    blocks: Tuple[BlockOut, ...] = ()
    instructors: Tuple[str, ...] = ()


@dataclass
class TermCatalog:
    """The active groups of one term, ready for evaluation."""
    groups: List[Group]                      # payload: GroupInfo; subject: subject_id
    by_code: Dict[int, Group]
    by_subject: Dict[int, List[Group]]       # sorted by code
    subject_order: List[int]                 # by subject name, then id
    search_text: Dict[int, str]              # subject_id -> folded name, codes, teachers
    by_normalized_name: Dict[str, int]       # subject_name_key(name) -> subject_id


_cache: Dict[int, Tuple[tuple, float, TermCatalog]] = {}
_cache_lock = threading.Lock()


def _fingerprint(db: Session, term_id: int) -> tuple:
    courses = db.query(
        func.count(Course.id),
        func.coalesce(func.sum(Course.id), 0),
        func.coalesce(func.sum(Course.code), 0),
        func.coalesce(func.sum(Course.subject_id), 0),
        func.coalesce(func.sum(Course.teacher_id), 0),
        func.coalesce(func.sum(case((Course.is_active.is_(True), Course.id), else_=0)), 0),
    ).filter(Course.term_id == term_id).one()
    blocks = (
        db.query(func.count(CourseSchedule.id), func.coalesce(func.sum(CourseSchedule.id), 0))
        .join(Course, CourseSchedule.course_id == Course.id)
        .filter(Course.term_id == term_id)
        .one()
    )
    return tuple(courses) + tuple(blocks)


def _load(db: Session, term_id: int) -> TermCatalog:
    rows = (
        db.query(
            Course.id, Course.code, Course.subject_id,
            func.coalesce(Subject.name, Course.subject), Subject.catalog_code,
            Course.component, Course.section, Teacher.full_name,
        )
        .outerjoin(Subject, Course.subject_id == Subject.id)
        .outerjoin(Teacher, Course.teacher_id == Teacher.id)
        .filter(Course.term_id == term_id, Course.is_active.is_(True))
        .order_by(Course.code)
        .all()
    )
    block_instructors: Dict[int, List[str]] = {}
    for cid, tname in (
        db.query(CourseSchedule.course_id, Teacher.full_name)
        .join(Course, CourseSchedule.course_id == Course.id)
        .join(ScheduleInstructor, ScheduleInstructor.schedule_id == CourseSchedule.id)
        .join(Teacher, ScheduleInstructor.teacher_id == Teacher.id)
        .filter(Course.term_id == term_id, Course.is_active.is_(True))
        .order_by(ScheduleInstructor.position)
        .all()
    ):
        lst = block_instructors.setdefault(cid, [])
        if tname and tname not in lst:
            lst.append(tname)

    meetings: Dict[int, List[Meeting]] = {}
    shown: Dict[int, List[BlockOut]] = {}
    blocks = (
        db.query(
            CourseSchedule.course_id, CourseSchedule.day, CourseSchedule.start_time,
            CourseSchedule.end_time, CourseSchedule.start_date, CourseSchedule.end_date,
            CourseSchedule.location,
        )
        .join(Course, CourseSchedule.course_id == Course.id)
        .filter(Course.term_id == term_id, Course.is_active.is_(True))
        .order_by(CourseSchedule.id)
        .all()
    )
    for b in blocks:
        meetings.setdefault(b.course_id, []).append(
            Meeting(parse_weekday(b.day), to_minutes(b.start_time), to_minutes(b.end_time), b.start_date, b.end_date)
        )
        shown.setdefault(b.course_id, []).append(BlockOut(
            day=b.day,
            start_time=b.start_time.strftime("%H:%M") if b.start_time else None,
            end_time=b.end_time.strftime("%H:%M") if b.end_time else None,
            start_date=b.start_date, end_date=b.end_date, location=b.location,
        ))

    groups, by_code, by_subject = [], {}, {}
    names: Dict[int, str] = {}
    by_normalized_name: Dict[str, int] = {}
    texts: Dict[int, List[str]] = {}
    for r in rows:
        insts: List[str] = []
        if r[7]:
            insts.append(r[7])
        for n in block_instructors.get(r.id, ()):
            if n not in insts:
                insts.append(n)
        subj_name = r[3]
        info = GroupInfo(r.id, r.code, r.subject_id, subj_name, r.catalog_code, r.component, r.section,
                         r[7], tuple(shown.get(r.id, ())), tuple(insts))
        g = Group(code=r.code, subject=r.subject_id, component=r.component or "",
                  meetings=tuple(meetings.get(r.id, ())), payload=info)
        groups.append(g)
        by_code[r.code] = g
        by_subject.setdefault(r.subject_id, []).append(g)
        names.setdefault(r.subject_id, subj_name)
        by_normalized_name.setdefault(subject_name_key(subj_name), r.subject_id)
        texts.setdefault(r.subject_id, [fold(subj_name)]).extend([str(r.code), fold(r[7] or "")])
    order = sorted(by_subject, key=lambda sid: (names[sid].casefold(), sid))
    return TermCatalog(groups, by_code, by_subject, order, {sid: " ".join(t) for sid, t in texts.items()}, by_normalized_name)


def term_catalog(db: Session, term_id: int) -> TermCatalog:
    fingerprint = _fingerprint(db, term_id)
    now = clock.monotonic()
    with _cache_lock:
        hit = _cache.get(term_id)
        if hit and hit[0] == fingerprint and now - hit[1] < FIT_CACHE_TTL:
            return hit[2]
    catalog = _load(db, term_id)
    with _cache_lock:
        _cache[term_id] = (fingerprint, now, catalog)
    return catalog


def clear_cache() -> None:
    with _cache_lock:
        _cache.clear()


def _hhmm(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _clash_out(c: Clash) -> ClashOut:
    other = c.group.payload if c.group is not None else None
    return ClashOut(
        reason="blocked" if c.blocked else "selected",
        day=WEEKDAYS[c.meeting.weekday],
        start_time=_hhmm(c.meeting.start),
        end_time=_hhmm(c.meeting.end),
        code=other.code if other else None,
        subject=other.subject if other else None,
        component=other.component if other else None,
        with_day=WEEKDAYS[c.other.weekday],
        with_start_time=_hhmm(c.other.start),
        with_end_time=_hhmm(c.other.end),
    )


def _group_out(v: GroupVerdict, selected_codes) -> GroupFit:
    info: GroupInfo = v.group.payload
    return GroupFit(
        course_id=info.course_id, schedules=list(info.blocks),
        code=info.code, section=info.section, component=info.component, teacher_name=info.teacher_name,
        selected=info.code in selected_codes, verdict=v.verdict,
        clashes=[_clash_out(c) for c in v.clashes],
    )


def build_fit_context(
    catalog: TermCatalog,
    courses: Sequence[GeneratorCourseFilter],
    selected_codes: Sequence[int],
    freetime: Optional[Dict[str, List[int]]],
) -> Tuple[FitContext, Set[int]]:
    """Build a ``FitContext`` from Generator course filters, fixed codes, and blocked time."""
    subject_options: Dict[int, List[Option]] = {}
    selected_subjects: Set[int] = set()
    for cf in courses:
        sid = catalog.by_normalized_name.get(subject_name_key(cf.subject))
        if sid is None or sid not in catalog.by_subject:
            continue
        selected_subjects.add(sid)
        all_groups = catalog.by_subject[sid]
        professors = set(cf.profesores or ())
        codes = set(cf.codes or ())
        if not professors and not codes:
            usable = all_groups
        else:
            by_component: Dict[str, List[Group]] = {}
            for g in all_groups:
                by_component.setdefault(g.component or "", []).append(g)
            usable = []
            any_match = False
            for comp_groups in by_component.values():
                matched = [
                    g for g in comp_groups
                    if g.code in codes or bool(professors.intersection(g.payload.instructors))
                ]
                any_match = any_match or bool(matched)
                usable.extend(matched or comp_groups)
            if not any_match:
                usable = []
        subject_options[sid] = build_options(str(sid), usable) if usable else []

    dedup_codes = list(dict.fromkeys(selected_codes))
    selected = [catalog.by_code[c] for c in dedup_codes if c in catalog.by_code]
    for g in selected:
        selected_subjects.add(g.subject)
    ctx = FitContext(
        selected,
        blocked_meetings(freetime or {}),
        subject_options=subject_options,
    )
    return ctx, selected_subjects


router = APIRouter(prefix="/catalog", tags=["Catalog fit"])


@router.post("/fit", response_model=FitResponse)
def catalog_fit(
    body: FitRequest,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user),
):
    """
    Classifies subjects and their groups as `fits`, `conflicts` or `pending`
    against the selected groups (`selected_codes`, at most 20) and the blocked
    free time, with the generator's conflict rules.

    A subject fits when one group of each of its components can be chosen
    without conflicts; its own selected groups are treated as replaceable.
    `selection` echoes each selected code, flagging codes no longer offered
    (`found: false`) and clashes inside the selection.
    """
    try:
        term = resolve_term(db, body.term)
        catalog = term_catalog(db, term.id)
        selected_codes = list(dict.fromkeys(body.selected_codes))
        ctx, selected_subjects = build_fit_context(catalog, body.courses, selected_codes, body.freetime)

        selection_out = []
        for code in selected_codes:
            g = catalog.by_code.get(code)
            if g is None:
                selection_out.append(SelectedGroupOut(code=code, found=False))
                continue
            info: GroupInfo = g.payload
            v = ctx.evaluate_group(g)
            selection_out.append(SelectedGroupOut(
                code=code, found=True, subject=info.subject, subject_id=info.subject_id,
                catalog_code=info.catalog_code, component=info.component, section=info.section,
                verdict=v.verdict, clashes=[_clash_out(c) for c in v.clashes],
            ))

        reasons = {}
        if body.subject_ids is not None:
            subject_ids = [sid for sid in dict.fromkeys(body.subject_ids) if sid in catalog.by_subject]
        elif body.search is not None:
            f = body.search
            hits = subject_search.term_index(db, term.id).search(
                q=f.q, area=f.area, attribute=f.attribute, credits=f.credits, career=f.career,
            )
            subject_ids = [h.doc.subject_id for h in hits if h.doc.subject_id in catalog.by_subject]
            reasons = {h.doc.subject_id: list(h.reasons) for h in hits}
        else:
            subject_ids = catalog.subject_order
            if body.q and body.q.strip():
                needle = fold(body.q)
                subject_ids = [sid for sid in subject_ids if needle in catalog.search_text[sid]]

        allowed = {FITS, PENDING} if body.include_pending else {FITS}
        results: List[SubjectFit] = []
        for sid in subject_ids:
            sv = ctx.evaluate_subject(catalog.by_subject[sid])
            if body.only_fitting and sv.verdict not in allowed:
                continue
            group_verdicts = [v for v in sv.groups if not body.only_fitting or v.verdict in allowed]
            first: GroupInfo = catalog.by_subject[sid][0].payload
            results.append(SubjectFit(
                subject_id=sid, subject=first.subject, catalog_code=first.catalog_code,
                selected=sid in selected_subjects, verdict=sv.verdict,
                groups=[_group_out(v, selected_codes) for v in group_verdicts],
                reasons=reasons.get(sid) if body.search is not None else None,
            ))

        total = len(results)
        if body.subject_ids is None:
            start = (body.page - 1) * body.page_size
            results = results[start:start + body.page_size]
        return FitResponse(
            term=term.code, total=total, page=body.page,
            page_size=body.page_size if body.subject_ids is None else max(total, 1),
            selection=selection_out, subjects=results,
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")


__all__ = ["router", "term_catalog", "clear_cache", "CONFLICTS"]
