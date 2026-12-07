"""Elective recommendations (openspec change add-elective-explorer).

The student's context (program, passed subjects, missing credits, interests,
selection) travels only in the request body; the server neither stores nor
logs it. Grades are never requested.
"""
from datetime import datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.fit import MAX_COURSES, MAX_SELECTED_GROUPS, BlockOut, GeneratorCourseFilter
from app.schemas.schedule import validate_freetime

PASSED_MAX = 300
INTERESTS_MAX = 100
ELECTIVES_PAGE_SIZE_MAX = 50


class ElectiveRequest(BaseModel):
    term: Optional[str] = Field(default=None, min_length=1, max_length=20)
    # Program code; without one (or with an empty list) the search is open.
    program: Optional[str] = Field(default=None, min_length=1, max_length=40)
    category: Optional[str] = Field(default=None, min_length=1, max_length=100)
    passed_codes: List[str] = Field(default_factory=list, max_length=PASSED_MAX)
    interests: Optional[str] = Field(default=None, max_length=INTERESTS_MAX)
    missing_credits: Optional[int] = Field(default=None, ge=0, le=300)
    courses: List[GeneratorCourseFilter] = Field(default_factory=list, max_length=MAX_COURSES)
    selected_codes: List[int] = Field(default_factory=list, max_length=MAX_SELECTED_GROUPS)
    freetime: Optional[Dict[str, List[int]]] = Field(default_factory=dict)
    # False: also list eligible subjects that clash or have no time, after the fitting ones.
    only_fitting: bool = True
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=ELECTIVES_PAGE_SIZE_MAX)

    @field_validator("freetime")
    @classmethod
    def _bound_freetime(cls, value):
        return validate_freetime(value)

    @field_validator("passed_codes")
    @classmethod
    def _bound_codes(cls, value):
        if any(len(c) > 40 for c in value):
            raise ValueError("catalog codes are at most 40 characters")
        return value


class CombinationRequest(ElectiveRequest):
    target_credits: int = Field(ge=1, le=30)


class SuggestedGroup(BaseModel):
    course_id: int
    code: int
    component: Optional[str] = None
    section: Optional[str] = None
    teacher_name: Optional[str] = None
    schedules: List[BlockOut] = Field(default_factory=list)


class Recommendation(BaseModel):
    subject_id: int
    name: str
    catalog_code: Optional[str] = None
    credits: Optional[int] = None
    categories: List[str] = Field(default_factory=list)
    prerequisites: Optional[str] = None
    theme_score: int
    new_days: List[str]
    reasons: List[str]
    verdict: Literal["fits", "conflicts", "pending"] = "fits"
    # One fitting group per component (empty when it does not fit); adding them keeps the week conflict-free.
    groups: List[SuggestedGroup]


class ProgramInfo(BaseModel):
    code: str
    name: str
    version: Optional[str] = None
    imported_at: datetime


class Excluded(BaseModel):
    conflicts: int
    pending: int
    passed: int


class RecommendationResponse(BaseModel):
    term: str
    program: Optional[ProgramInfo] = None
    study_plan: Optional[str] = None
    open_mode: bool
    notice: Optional[str] = None
    total: int
    page: int
    page_size: int
    excluded: Excluded
    items: List[Recommendation]


class Proposal(BaseModel):
    total_credits: int
    new_days: List[str]
    subjects: List[Recommendation]


class CombinationResponse(BaseModel):
    term: str
    program: Optional[ProgramInfo] = None
    study_plan: Optional[str] = None
    open_mode: bool
    notice: Optional[str] = None
    target_credits: int
    # True when the search stopped at a cap (candidates, proposals or time).
    truncated: bool
    proposals: List[Proposal]
