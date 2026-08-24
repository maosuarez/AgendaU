from pydantic import BaseModel, Field, model_validator
from typing import List, Optional, NamedTuple, Annotated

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

# Schema for course creation requests
class CourseCreate(CourseBase):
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


class CourseRowSubject(NamedTuple):
    code: int
    teacher_id: int
    teacher_name: str

class FreeTime(BaseModel):
    day: str
    hour: int

class FilteredCourses(BaseModel):
    subject: List[str]
    teacher_name: Optional[List[str]]
    code: Optional[List[int]]
    free_time: Optional[List[FreeTime]]

class ConfigDict(CourseBase):
    id: int
    teacher_id: int
    
    class ConfigDict:
        orm_mode = True

class SubjectOption(BaseModel):
    """Subject option for selector"""
    subject: str
    count: int  # Number of available courses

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

