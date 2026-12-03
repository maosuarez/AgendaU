from datetime import datetime
from pydantic import BaseModel, ConfigDict

from app.schemas.schedule_data import ScheduleData


class SaveScheduleRequest(BaseModel):
    name: str
    schedule_data: ScheduleData  # The serialized ScheduleResponse object (max 64 KiB)


class SavedScheduleResponse(BaseModel):
    id: int
    name: str
    schedule_data: dict
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
