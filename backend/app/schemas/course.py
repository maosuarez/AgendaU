from pydantic import BaseModel, Field, model_validator
from typing import List, Optional, Annotated

from app.schemas.course_schedule import CourseScheduleCreate

# Constraints
SUBJECT_MAX = 100
TEACHER_MAX = 100
SCHEDULES_MAX = 10


# Base course schema
class CourseBase(BaseModel):
    subject: Annotated[str, Field(min_length=1, max_length=SUBJECT_MAX)]
    code: Annotated[int, Field(strict=True, gt=0)]
    # To limit maximum code (for example 6 digits), add:
    # code: Annotated[int, Field(strict=True, gt=0, le=999999)]

TERM_CODE_MAX = 20


# Schema for course creation requests
class CourseCreate(CourseBase):
    # Academic term code (e.g. "2027-1"); the active term when omitted.
    term: Optional[Annotated[str, Field(min_length=1, max_length=TERM_CODE_MAX)]] = None
    teacher_name: Annotated[str, Field(min_length=1, max_length=TEACHER_MAX)]
    schedules: Annotated[
        List[CourseScheduleCreate],
        Field(min_length=1, max_length=SCHEDULES_MAX)
    ]

class CourseUpdate(BaseModel):
    subject: Optional[Annotated[str, Field(min_length=1, max_length=SUBJECT_MAX)]] = None
    code: Optional[Annotated[int, Field(strict=True, gt=0)]] = None
    teacher_name: Optional[Annotated[str, Field(min_length=1, max_length=TEACHER_MAX)]] = None
    schedules: Optional[
        Annotated[
            List[CourseScheduleCreate],
            Field(min_length=1, max_length=SCHEDULES_MAX)
        ]
    ] = None

    @model_validator(mode="after")
    def validate_any_field_present(self):
        if (
            self.subject is None and
            self.code is None and
            self.teacher_name is None and
            self.schedules is None
        ):
            raise ValueError("At least one field must be provided for update.")

        return self


class SubjectOption(BaseModel):
    """Subject option for selector"""
    subject: str
    count: int  # Number of available courses
    # Tells apart catalog subjects that share a name
    catalog_code: Optional[str] = None
    credits: Optional[int] = None

class CodeOption(BaseModel):
    """Code option filtered by subject"""
    code: int
    course_id: int

class TeacherOption(BaseModel):
    """Teacher option filtered by subject"""
    id: int
    full_name: str

class TeacherNameSuggestion(BaseModel):
    """Teacher name suggestion for autocomplete"""
    full_name: str

class LocationSuggestion(BaseModel):
    """Location/classroom suggestion for autocomplete"""
    location: str



class TermOut(BaseModel):
    code: str
    name: Optional[str] = None
    is_active: bool


class TermList(BaseModel):
    active: Optional[str]
    terms: List[TermOut]
