from datetime import date
from pydantic import BaseModel, Field
from typing import Optional, Annotated

# Base model for schedules
class CourseScheduleBase(BaseModel):
    day: str  # Monday ... Sunday
    start_time: str  # "HH:MM", any time of day
    end_time: str  # "HH:MM", after start_time
    location: Optional[Annotated[str, Field(max_length=200)]] = None
    # Optional date range; both or neither. None means the whole term.
    start_date: Optional[date] = None
    end_date: Optional[date] = None

class CourseScheduleCreate(CourseScheduleBase):
    pass

class CourseSchedule(CourseScheduleBase):
    id: int
    course_id: int
    
    class ConfigDict:
        orm_mode = True