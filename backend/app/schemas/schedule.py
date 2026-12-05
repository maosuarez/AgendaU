from datetime import date
from typing import List, Optional, Dict
from pydantic import BaseModel, Field, field_validator

from app.scheduling import parse_weekday

# Input bounds for POST /generate-schedules (spec: schedule-generation).
MAX_SUBJECTS = 12
MAX_SUBJECT_NAME_LENGTH = 255
MAX_FILTER_ITEMS = 50
MAX_FREETIME_DAYS = 7
MAX_FREETIME_HOURS_PER_DAY = 24
CATALOG_CODE_MAX = 40


def validate_freetime(value: Optional[Dict[str, List[int]]]):
    """Free time: at most 7 English weekdays (any case) -> hours 0-23, at most 24 each."""
    if not value:
        return value
    if len(value) > MAX_FREETIME_DAYS:
        raise ValueError(f"Free time can list at most {MAX_FREETIME_DAYS} days")
    if any(len(hours) > MAX_FREETIME_HOURS_PER_DAY for hours in value.values()):
        raise ValueError(f"Free time can list at most {MAX_FREETIME_HOURS_PER_DAY} hours per day")
    for day, hours in value.items():
        if parse_weekday(day) is None:
            raise ValueError(f"Free time day '{day}' must be an English weekday name")
        if any(not 0 <= h <= 23 for h in hours):
            raise ValueError("Free time hours must be between 0 and 23")
    return value


# Pydantic models for request/response
class SubjectPreference(BaseModel):
    """
    Preferences for filtering the groups of a subject.

    - If both filters are present: UNION (OR) - groups matching EITHER
    - If only one is present: filters by that criterion only
    - If both are empty: all groups of the subject
    A professor matches any instructor of the group. Filters restrict only the
    components (LEC, LAB, ...) in which at least one group matches.

    ``catalog_code`` picks the subject when several catalog codes share its name.
    """
    profesores: Optional[List[str]] = Field(default_factory=list, max_length=MAX_FILTER_ITEMS)
    codes: Optional[List[int]] = Field(default_factory=list, max_length=MAX_FILTER_ITEMS)
    catalog_code: Optional[str] = Field(default=None, min_length=1, max_length=CATALOG_CODE_MAX)


class FilteredCourses(BaseModel):
    preferencias: Dict[str, SubjectPreference]
    # Academic term code; the active term when omitted.
    term: Optional[str] = Field(default=None, min_length=1, max_length=20)
    # English weekday (any case) -> hours 0-23 that must stay free.
    freetime: Optional[Dict[str, List[int]]] = Field(default_factory=dict)

    @field_validator("preferencias")
    @classmethod
    def _bound_preferencias(cls, value: Dict[str, SubjectPreference]):
        if len(value) > MAX_SUBJECTS:
            raise ValueError(f"At most {MAX_SUBJECTS} subjects per request")
        if any(len(name) > MAX_SUBJECT_NAME_LENGTH for name in value):
            raise ValueError(f"Subject names must be at most {MAX_SUBJECT_NAME_LENGTH} characters")
        return value

    @field_validator("freetime")
    @classmethod
    def _bound_freetime(cls, value: Optional[Dict[str, List[int]]]):
        return validate_freetime(value)

    class ConfigDict:
        json_schema_extra = {
            "example": {
                "preferencias": {
                    "Calculus I": {"profesores": [], "codes": []},
                    "Physics I": {"profesores": ["Dr. John Doe"], "codes": []},
                },
                "freetime": {"monday": [10, 11, 12], "tuesday": [13, 14, 15]},
            }
        }


class CourseScheduleInfo(BaseModel):
    # day/start_time/end_time are null for blocks still "to be determined".
    day: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    location: Optional[str] = None
    instructors: List[str] = Field(default_factory=list)


class CourseInfo(BaseModel):
    subject: str
    code: int
    teacher_name: Optional[str] = None
    section: Optional[str] = None
    component: Optional[str] = None
    catalog_code: Optional[str] = None
    credits: Optional[int] = None
    pending_schedule: bool = False
    schedules: List[CourseScheduleInfo]


class ScheduleBlock(BaseModel):
    """One scheduled meeting with its exact times and dates."""
    course_code: int
    subject: str
    component: Optional[str] = None
    day: str
    start_time: str
    end_time: str
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    location: Optional[str] = None


class ScheduleResponse(BaseModel):
    schedule_number: int
    courses: List[CourseInfo]
    total_credits: Optional[int] = None
    blocks: List[ScheduleBlock] = Field(default_factory=list)
    schedule_matrix: List[List[str]]  # Weekly grid: subject names, "" where free
    hour_labels: List[str]  # One label per grid row ("7:00" ...), at least 7:00-18:00
    day_labels: List[str]  # One label per grid column, at least Monday-Saturday
    notices: List[str] = Field(default_factory=list)
