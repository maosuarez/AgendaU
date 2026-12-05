"""POST /generate-schedules: conflict-free combinations of course groups.

Meetings are compared as dated time intervals (app/scheduling). For each
requested subject one group of every component it offers is chosen. The
response keeps the weekly grid (``schedule_matrix`` + labels) for existing
clients and adds the exact ``blocks`` and ``notices``.
"""
import logging
import random
from math import ceil
from typing import Dict, List, Optional, Sequence

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload, selectinload

from app.auth import get_current_user
from app.catalog import resolve_term
from app.database import get_db
from app.models.course import Course
from app.models.course_schedule import CourseSchedule
from app.models.profile import Profile
from app.models.schedule_instructor import ScheduleInstructor
from app.models.subject import Subject, SubjectCatalogCode
from app.text_search import subject_name_key
from app.scheduling import WEEKDAYS, Group, Meeting, Option, blocked_meetings, build_options, combine, parse_weekday, to_minutes
from app.schemas.schedule import (
    CourseInfo,
    CourseScheduleInfo,
    FilteredCourses,
    ScheduleBlock,
    ScheduleResponse,
    SubjectPreference,
)

logger = logging.getLogger("app")

# The grid always covers at least 07:00-19:00, Monday-Saturday.
GRID_FIRST_HOUR = 7
GRID_END_HOUR = 19
GRID_MIN_DAYS = 6

PAIRING_NOTICE = (
    "{subject}: the pairing of its {components} groups is not linked in the catalog; "
    "confirm in SIGA that these groups can be taken together."
)
PENDING_NOTICE = "{subject} {code}: some meetings have no scheduled time yet (to be determined)."


class GenerationError(ValueError):
    """Error whose message is safe to return to the client."""

    status_code = 400


class NoCoursesForSubjectError(GenerationError):
    """A requested subject has no group matching the user's preferences."""


class AmbiguousSubjectError(GenerationError):
    """A subject name matches several catalog codes and none was given."""


class NoCompatibleComponentsError(GenerationError):
    """Every combination of a subject's components conflicts internally."""

    status_code = 404


def index_to_hour(hour: int) -> str:
    return f"{hour}:00"


def _hhmm(value) -> Optional[str]:
    return value.strftime("%H:%M") if value is not None else None


def _instructor_names(course: Course) -> List[str]:
    names: List[str] = []
    if course.teacher is not None:
        names.append(course.teacher.full_name)
    for block in course.schedules:
        for item in block.instructors:
            if item.teacher is not None and item.teacher.full_name not in names:
                names.append(item.teacher.full_name)
    return names


def _to_group(course: Course) -> Group:
    meetings = tuple(
        Meeting(parse_weekday(s.day), to_minutes(s.start_time), to_minutes(s.end_time), s.start_date, s.end_date)
        for s in course.schedules
    )
    return Group(code=course.code, subject=course.subject, component=course.component or "",
                 meetings=meetings, payload=course)


class ScheduleGenerator:
    def __init__(self, db: Session, term_id: Optional[int] = None):
        self.db = db
        # Only groups of this term are considered (spec: academic-terms).
        self.term_id = term_id

    def _subject_courses(self, subject: str, preference: SubjectPreference) -> List[Course]:
        key = subject_name_key(subject)
        canonical = self.db.query(Subject).filter(Subject.normalized_name == key).first()
        if canonical is None and preference.catalog_code:
            alias = (
                self.db.query(SubjectCatalogCode)
                .filter(SubjectCatalogCode.catalog_code == preference.catalog_code)
                .first()
            )
            canonical = alias.subject if alias is not None else (
                self.db.query(Subject).filter(Subject.catalog_code == preference.catalog_code).first()
            )
        query = (
            self.db.query(Course)
            .options(
                joinedload(Course.teacher),
                joinedload(Course.subject_ref),
                selectinload(Course.schedules)
                .selectinload(CourseSchedule.instructors)
                .joinedload(ScheduleInstructor.teacher),
            )
            .filter(Course.is_active.is_(True))
        )
        if canonical is not None:
            query = query.filter(Course.subject_id == canonical.id)
        else:
            query = query.filter(Course.subject == subject)
        if self.term_id is not None:
            query = query.filter(Course.term_id == self.term_id)
        return query.order_by(Course.code).all()

    def subject_groups(self, subject: str, preference: SubjectPreference) -> List[Group]:
        """Groups of a subject after the per-component union filter."""
        courses = self._subject_courses(subject, preference)
        if not courses:
            raise NoCoursesForSubjectError(f"No courses found for '{subject}' with the specified preferences")

        professors = set(preference.profesores or [])
        codes = set(preference.codes or [])
        if not professors and not codes:
            return [_to_group(c) for c in courses]

        def matches(course: Course) -> bool:
            return course.code in codes or bool(professors.intersection(_instructor_names(course)))

        by_component: Dict[str, List[Course]] = {}
        for c in courses:
            by_component.setdefault(c.component or "", []).append(c)
        selected: List[Course] = []
        any_match = False
        for component_courses in by_component.values():
            matched = [c for c in component_courses if matches(c)]
            any_match = any_match or bool(matched)
            selected.extend(matched or component_courses)
        if not any_match:
            raise NoCoursesForSubjectError(f"No courses found for '{subject}' with the specified preferences")
        return [_to_group(c) for c in selected]

    def generate(self, filters: FilteredCourses, max_results: int = 10, rng=None):
        """Returns ``(combinations, notices)``; each combination is a list of Options."""
        options_by_subject: Dict[str, List[Option]] = {}
        notices: List[str] = []
        for subject, preference in filters.preferencias.items():
            groups = self.subject_groups(subject, preference)
            options = build_options(subject, groups)
            if not options:
                raise NoCompatibleComponentsError(
                    f"'{subject}' has no combination of its components without conflicts"
                )
            components = sorted({g.component for g in groups if g.component})
            if len(components) > 1 and not any(g.link for g in groups):
                notices.append(PAIRING_NOTICE.format(subject=subject, components=" + ".join(components)))
            options_by_subject[subject] = options
        combos = combine(options_by_subject, blocked_meetings(filters.freetime or {}), max_results, rng or random)
        return combos, notices


def format_schedule(groups: Sequence[Group]):
    """Weekly grid of subject names plus its hour and day labels.

    The grid covers at least 07:00-19:00 and Monday-Saturday and grows to fit
    every meeting. A cell is occupied when a meeting overlaps that hour on that
    weekday, whatever its dates; ``blocks`` carries exact times and dates.
    """
    first, end, days = GRID_FIRST_HOUR, GRID_END_HOUR, GRID_MIN_DAYS
    scheduled = [(g, m) for g in groups for m in g.meetings if m.scheduled]
    for _, m in scheduled:
        first = min(first, m.start // 60)
        end = max(end, ceil(m.end / 60))
        days = max(days, m.weekday + 1)
    matrix = [["" for _ in range(days)] for _ in range(end - first)]
    for g, m in scheduled:
        for hour in range(m.start // 60, ceil(m.end / 60)):
            row = matrix[hour - first]
            cell = row[m.weekday]
            if not cell:
                row[m.weekday] = g.subject
            elif g.subject not in cell.split(" / "):
                row[m.weekday] = f"{cell} / {g.subject}"
    return matrix, [index_to_hour(h) for h in range(first, end)], list(WEEKDAYS[:days])


def _course_info(group: Group) -> CourseInfo:
    course: Course = group.payload
    return CourseInfo(
        subject=course.subject,
        code=course.code,
        teacher_name=course.teacher.full_name if course.teacher else None,
        section=course.section,
        component=course.component,
        catalog_code=course.subject_ref.catalog_code if course.subject_ref else None,
        credits=course.subject_ref.credits if course.subject_ref else None,
        pending_schedule=group.pending,
        schedules=[
            CourseScheduleInfo(
                day=s.day,
                start_time=_hhmm(s.start_time),
                end_time=_hhmm(s.end_time),
                start_date=s.start_date,
                end_date=s.end_date,
                location=s.location,
                instructors=[i.teacher.full_name for i in s.instructors if i.teacher],
            )
            for s in course.schedules
        ],
    )


def _blocks(group: Group) -> List[ScheduleBlock]:
    course: Course = group.payload
    return [
        ScheduleBlock(
            course_code=course.code,
            subject=course.subject,
            component=course.component,
            day=WEEKDAYS[m.weekday],
            start_time=_hhmm(s.start_time),
            end_time=_hhmm(s.end_time),
            start_date=s.start_date,
            end_date=s.end_date,
            location=s.location,
        )
        for s, m in zip(course.schedules, group.meetings)
        if m.scheduled
    ]


def _option_credits(option: Option) -> Optional[int]:
    """Credits of the subject represented by ``option`` (counted once across components)."""
    return next(
        (
            g.payload.subject_ref.credits
            for g in option.groups
            if g.payload.subject_ref is not None and g.payload.subject_ref.credits is not None
        ),
        None,
    )


def build_response(combos: List[List[Option]], notices: List[str]) -> List[ScheduleResponse]:
    response = []
    for idx, combo in enumerate(combos, 1):
        groups = [g for option in combo for g in option.groups]
        matrix, hour_labels, day_labels = format_schedule(groups)
        known_credits = [c for c in (_option_credits(option) for option in combo) if c is not None]
        response.append(ScheduleResponse(
            schedule_number=idx,
            courses=[_course_info(g) for g in groups],
            total_credits=sum(known_credits) if known_credits else None,
            blocks=[b for g in groups for b in _blocks(g)],
            schedule_matrix=matrix,
            hour_labels=hour_labels,
            day_labels=day_labels,
            notices=list(notices) + [PENDING_NOTICE.format(subject=g.subject, code=g.code) for g in groups if g.pending],
        ))
    return response


router = APIRouter(prefix="/generate-schedules", tags=["Generate Schedules"])


@router.post("", response_model=List[ScheduleResponse])
async def generate_schedules(
    filters: FilteredCourses,
    count: int = Query(default=10, ge=1, le=50, description="Number of random schedules to return. Range: 1-50."),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user),
):
    """
    Generates up to `count` **randomized** conflict-free combinations.

    **Requires authentication** (resolves to the local creator in no-auth mode).
    Input is bounded: at most 12 subjects, 50 professors and 50 codes per subject.

    Meetings conflict when they share a weekday, their times overlap and their
    date ranges share a date of that weekday. One group of every component
    (LEC, LAB, ...) of each subject is chosen.

    **Body:** `preferencias` (subjects with optional professor/code filters and
    catalog code), `freetime` (English weekday -> hours 0-23 that must remain
    free) and `term` (the active term by default).
    """
    try:
        if not filters.preferencias:
            raise HTTPException(status_code=400, detail="No valid preferences were provided")
        term = resolve_term(db, filters.term)
        combos, notices = ScheduleGenerator(db, term_id=term.id).generate(filters, max_results=count)
        if not combos:
            raise HTTPException(
                status_code=404,
                detail="No valid schedule combinations were found for the given preferences",
            )
        return build_response(combos, notices)
    except HTTPException:
        raise
    except GenerationError as e:
        # Our own messages (they name the subject the user picked); other
        # errors fall through to the generic 500 so internals are never echoed.
        raise HTTPException(status_code=e.status_code, detail=str(e))
    except Exception:
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")
