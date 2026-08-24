from typing import List, Optional, Dict
from pydantic import BaseModel, Field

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
    profesores: Optional[List[str]] = Field(default_factory=list)
    codes: Optional[List[int]] = Field(default_factory=list)

class FilteredCourses(BaseModel):
    preferencias: Dict[str, SubjectPreference]
    freetime: Optional[Dict[str, List[int]]] = Field(default_factory=dict)
    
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
