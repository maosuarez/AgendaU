"""Subject detail and curation (openspec change add-course-metadata)."""
from typing import Annotated, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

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
    catalog_codes: List[str] = Field(default_factory=list)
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


# --- Topic search (openspec change add-topic-search) ------------------------

SEARCH_QUERY_MAX = 100
SEARCH_PAGE_SIZE_MAX = 100
MatchField = Literal["name", "keyword", "area", "attribute", "description"]


class SearchItem(BaseModel):
    subject_id: int
    name: str
    catalog_code: Optional[str] = None
    catalog_codes: List[str] = Field(default_factory=list)
    area: Optional[AreaOut] = None
    credits: Optional[int] = None
    attributes: List[str] = Field(default_factory=list)
    description: Optional[str] = None   # shortened
    group_count: int
    score: int
    # Where the query matched, strongest first. Empty when there is no query.
    reasons: List[MatchField] = Field(default_factory=list)


class AttributeFacet(BaseModel):
    name: str
    count: int


class SearchFacets(BaseModel):
    attributes: List[AttributeFacet]
    credits: List[int]


class SearchResponse(BaseModel):
    term: str
    total: int
    page: int
    page_size: int
    items: List[SearchItem]
    facets: SearchFacets


class AreaCount(BaseModel):
    code: str
    name: Optional[str] = None
    count: int


class AreaList(BaseModel):
    term: str
    areas: List[AreaCount]


# --- Keyword suggestions (openspec add-topic-search, decision 3) ------------

SUGGESTIONS_MAX = 5000


class Suggestion(BaseModel):
    model_config = ConfigDict(extra="forbid")
    catalog_code: Annotated[str, Field(min_length=1, max_length=40)]
    keywords: Annotated[List[Keyword], Field(max_length=KEYWORDS_MAX)] = Field(default_factory=list)
    description: Optional[Annotated[str, Field(max_length=DESCRIPTION_MAX)]] = None


class SuggestionFile(BaseModel):
    """Reviewable file written by any offline process; imported by a creator."""
    model_config = ConfigDict(extra="forbid")
    schema_version: Literal[1]
    suggestions: Annotated[List[Suggestion], Field(max_length=SUGGESTIONS_MAX)]


class SuggestionReport(BaseModel):
    subjects_updated: int
    keywords_added: int
    descriptions_set: int
    # Keywords not added because the subject already has 30.
    keywords_over_limit: int
    unknown_codes: List[str]
