"""POST /catalog/fit request and response (openspec change add-fit-filter)."""
from datetime import date
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.schedule import validate_freetime

MAX_SELECTED_GROUPS = 20
MAX_COURSES = 12
MAX_SUBJECT_IDS = 50
FIT_PAGE_SIZE_MAX = 100
FIT_QUERY_MAX = 100

Verdict = Literal["fits", "conflicts", "pending"]


class GeneratorCourseFilter(BaseModel):
    """One course from the student's Generator selection (subject + optional filters)."""
    subject: str = Field(min_length=1, max_length=255)
    profesores: List[str] = Field(default_factory=list, max_length=50)
    codes: List[int] = Field(default_factory=list, max_length=50)


class TopicFilter(BaseModel):
    """Topic search inside /catalog/fit (openspec add-topic-search): rank, then filter by fit."""
    q: Optional[str] = Field(default=None, max_length=FIT_QUERY_MAX)
    area: Optional[str] = Field(default=None, max_length=20)
    attribute: Optional[str] = Field(default=None, max_length=100)
    credits: Optional[int] = Field(default=None, ge=0, le=60)
    career: Optional[str] = Field(default=None, max_length=20)


class FitRequest(BaseModel):
    """What the student already has, plus which subjects to evaluate.

    Give ``subject_ids`` (at most 50) to evaluate those subjects, or leave it
    out to evaluate the term's listing filtered by ``q`` and paginated. With
    ``only_fitting`` the listing is filtered before paginating, so pages are
    full; pending subjects are kept only with ``include_pending``.
    """
    term: Optional[str] = Field(default=None, min_length=1, max_length=20)
    courses: List[GeneratorCourseFilter] = Field(default_factory=list, max_length=MAX_COURSES)
    selected_codes: List[int] = Field(default_factory=list, max_length=MAX_SELECTED_GROUPS)
    freetime: Optional[Dict[str, List[int]]] = Field(default_factory=dict)
    subject_ids: Optional[List[int]] = Field(default=None, max_length=MAX_SUBJECT_IDS)
    q: Optional[str] = Field(default=None, max_length=FIT_QUERY_MAX)
    # Ranked topic search instead of ``q``; results keep the search order and reasons.
    search: Optional[TopicFilter] = None
    only_fitting: bool = False
    include_pending: bool = False
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=25, ge=1, le=FIT_PAGE_SIZE_MAX)

    @field_validator("freetime")
    @classmethod
    def _bound_freetime(cls, value):
        return validate_freetime(value)


class ClashOut(BaseModel):
    """A meeting of the evaluated group and what it overlaps."""
    reason: Literal["selected", "blocked"]
    day: str
    start_time: str
    end_time: str
    # Set when reason == "selected"
    code: Optional[int] = None
    subject: Optional[str] = None
    component: Optional[str] = None
    with_day: str
    with_start_time: str
    with_end_time: str


class BlockOut(BaseModel):
    day: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    location: Optional[str] = None


class GroupFit(BaseModel):
    course_id: int
    code: int
    section: Optional[str] = None
    component: Optional[str] = None
    teacher_name: Optional[str] = None
    selected: bool = False
    verdict: Verdict
    clashes: List[ClashOut] = Field(default_factory=list)
    schedules: List[BlockOut] = Field(default_factory=list)


class SubjectFit(BaseModel):
    subject_id: int
    subject: str
    catalog_code: Optional[str] = None
    selected: bool = False
    verdict: Verdict
    groups: List[GroupFit]
    # With ``search``: where the query matched, strongest first.
    reasons: Optional[List[str]] = None


class SelectedGroupOut(BaseModel):
    code: int
    # False when the code is no longer offered in the term (withdrawn).
    found: bool
    subject: Optional[str] = None
    subject_id: Optional[int] = None
    catalog_code: Optional[str] = None
    component: Optional[str] = None
    section: Optional[str] = None
    # Against the other selected subjects and the blocked time.
    verdict: Optional[Verdict] = None
    clashes: List[ClashOut] = Field(default_factory=list)


class FitResponse(BaseModel):
    term: str
    total: int
    page: int
    page_size: int
    selection: List[SelectedGroupOut]
    subjects: List[SubjectFit]
