"""Request/response shapes of /me/curriculum (openspec add-profile-curriculum,
study-plan-admin-and-passed-subjects)."""
from datetime import datetime
from typing import Annotated, List, Optional

from pydantic import BaseModel, Field, StringConstraints

from app.models.profile_curriculum import EXTRA_MAX, PASSED_MAX

KEY_MAX = 300
ItemKey = Annotated[str, StringConstraints(min_length=1, max_length=KEY_MAX)]


class ExtraSubjectIn(BaseModel):
    """A passed catalog subject that is not an item of the plan."""
    catalog_code: str = Field(min_length=1, max_length=40)
    # Key of the elective or emphasis slot it fills, if any.
    slot_key: Optional[ItemKey] = None


class ExtraSubjectOut(BaseModel):
    catalog_code: str
    name: str
    slot_key: Optional[str] = None


class MyCurriculumIn(BaseModel):
    program_code: str = Field(min_length=1, max_length=40)
    version: str = Field(min_length=1, max_length=40)
    passed_keys: List[ItemKey] = Field(default_factory=list, max_length=PASSED_MAX)
    extra_subjects: List[ExtraSubjectIn] = Field(default_factory=list, max_length=EXTRA_MAX)


class MyCurriculumOut(BaseModel):
    program_code: str
    version: str
    # False when the chosen plan is no longer stored (deleted by a creator)
    available: bool
    passed_keys: List[str]
    extra_subjects: List[ExtraSubjectOut] = Field(default_factory=list)
    updated_at: Optional[datetime] = None
