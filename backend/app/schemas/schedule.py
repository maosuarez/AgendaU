from typing import List, Optional, Dict
from pydantic import BaseModel, Field, field_validator

# Input bounds for POST /generate-schedules (spec: schedule-generation).
MAX_SUBJECTS = 12
MAX_SUBJECT_NAME_LENGTH = 100
MAX_FILTER_ITEMS = 50
MAX_FREETIME_DAYS = 6
MAX_FREETIME_HOURS_PER_DAY = 12

# Pydantic models for request/response
class SubjectPreference(BaseModel):
    """
    Preferences for filtering courses of a subject.
    
    - If both filters are present: UNION (OR) - courses matching EITHER
    - If only one is present: filters by that criterion only
    - If both are empty: all courses for the subject
    
    Examples:
    - profesores=["Dr. Juan"], codes=[] -> Only Dr. Juan's courses
    - profesores=[], codes=[1001, 1002] -> Only courses 1001 or 1002
    - profesores=["Dr. Juan"], codes=[1001] -> Dr. Juan's courses OR code 1001
    """
    profesores: Optional[List[str]] = Field(default_factory=list, max_length=MAX_FILTER_ITEMS)
    codes: Optional[List[int]] = Field(default_factory=list, max_length=MAX_FILTER_ITEMS)

class FilteredCourses(BaseModel):
    preferencias: Dict[str, SubjectPreference]
    # Academic term code; the active term when omitted.
    term: Optional[str] = Field(default=None, min_length=1, max_length=20)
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
        if not value:
            return value
        if len(value) > MAX_FREETIME_DAYS:
            raise ValueError(f"Free time can list at most {MAX_FREETIME_DAYS} days")
        if any(len(hours) > MAX_FREETIME_HOURS_PER_DAY for hours in value.values()):
            raise ValueError(f"Free time can list at most {MAX_FREETIME_HOURS_PER_DAY} hours per day")
        return value
    
    class ConfigDict:
        json_schema_extra = {
            "example": {
                "preferencias": {
                    "Calculus I": {
                        "profesores": [],
                        "codes": []
                    },
                    "Physics I": {
                        "profesores": ["Dr. John Doe"],
                        "codes": []
                    }
                },
                "freetime": {
                    "monday": [10, 11, 12],
                    "tuesday": [13, 14, 15]
                }
            }
        }

class CourseScheduleInfo(BaseModel):
    day: str
    start_time: str
    end_time: str
    location: Optional[str] = None

class CourseInfo(BaseModel):
    subject: str
    code: int
    teacher_name: str
    schedules: List[CourseScheduleInfo]

class ScheduleResponse(BaseModel):
    schedule_number: int
    courses: List[CourseInfo]
    schedule_matrix: List[List[str]]  # Visual representation of schedule
    hour_labels: List[str]  # Hour labels (7am-6pm)
    day_labels: List[str]  # Day labels
