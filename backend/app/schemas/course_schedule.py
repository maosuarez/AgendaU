from pydantic import BaseModel, Field
from typing import Optional, Annotated

# Base model for schedules
class CourseScheduleBase(BaseModel):
    day: str # Monday, Tuesday, Wednesday, Thursday, Friday, Saturday
    start_time: str
    end_time: str
    location: Optional[Annotated[str, Field(max_length=200)]] = None

class CourseScheduleCreate(CourseScheduleBase):
    pass

class CourseSchedule(CourseScheduleBase):
    id: int
    course_id: int
    
    class ConfigDict:
        orm_mode = True