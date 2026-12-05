"""Request/response shapes of /me/curriculum (openspec add-profile-curriculum)."""
from datetime import datetime
from typing import Annotated, List, Optional

from pydantic import BaseModel, Field, StringConstraints

from app.models.profile_curriculum import PASSED_MAX

KEY_MAX = 300
ItemKey = Annotated[str, StringConstraints(min_length=1, max_length=KEY_MAX)]


class MyCurriculumIn(BaseModel):
    program_code: str = Field(min_length=1, max_length=40)
    version: str = Field(min_length=1, max_length=40)
    passed_keys: List[ItemKey] = Field(default_factory=list, max_length=PASSED_MAX)


class MyCurriculumOut(BaseModel):
    program_code: str
    version: str
    # False when the chosen plan is no longer stored (deleted by a creator)
    available: bool
    passed_keys: List[str]
    updated_at: Optional[datetime] = None
