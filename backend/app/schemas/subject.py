"""Subject detail and curation (openspec change add-course-metadata)."""
from typing import Annotated, List, Optional

from pydantic import BaseModel, Field, field_validator

DESCRIPTION_MAX = 4000
KEYWORDS_MAX = 30
KEYWORD_MAX = 50

Keyword = Annotated[str, Field(min_length=1, max_length=KEYWORD_MAX)]


class AreaOut(BaseModel):
    code: str
    name: Optional[str] = None


class KeywordOut(BaseModel):
    keyword: str
    source: str


class SubjectLink(BaseModel):
    subject_id: int
    name: str
    catalog_code: Optional[str] = None


class PrerequisitesOut(BaseModel):
    text: Optional[str] = None
    links: List[SubjectLink] = Field(default_factory=list)


class SubjectDetail(BaseModel):
    """Everything known about a subject; ``None`` means unknown."""
    id: int
    name: str
    catalog_code: Optional[str] = None
    career: Optional[str] = None
    area: Optional[AreaOut] = None
    credits: Optional[int] = None
    description: Optional[str] = None
    description_source: Optional[str] = None
    attributes: List[str] = Field(default_factory=list)
    keywords: List[KeywordOut] = Field(default_factory=list)
    prerequisites: Optional[PrerequisitesOut] = None


class SubjectCuration(BaseModel):
    """Creator edits. Only the fields sent change.

    ``description``: text makes it a manual description; null or blank removes
    the manual one (the next publication may fill it again).
    ``keywords``: the complete list (at most 30).
    """
    description: Optional[Annotated[str, Field(max_length=DESCRIPTION_MAX)]] = None
    keywords: Optional[Annotated[List[Keyword], Field(max_length=KEYWORDS_MAX)]] = None

    @field_validator("keywords")
    @classmethod
    def _no_blank_keywords(cls, value):
        if value is not None and any(not k.strip() for k in value):
            raise ValueError("keywords cannot be blank")
        return value
