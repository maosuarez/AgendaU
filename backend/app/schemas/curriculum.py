"""Study plan files and responses (openspec change add-curricula).

File format imported with ``PUT /curricula/{program_code}/{version}`` or
``python -m app.curriculum_import import FILE``. Each installation prepares it
from its own plan documents; it holds no student data::

    {
      "program_code": "ENG-INF",            # program code (also in the URL)
      "program_name": "Informatics Engineering",
      "version": "2025-1",                  # plan version (also in the URL)
      "effective_from": "2025-1",           # optional: first term it applies to
      "total_credits": 181,                 # optional: total declared by the document
      "notes": "...",                       # optional
      "semesters": [
        {"number": 1,
         "credit_limit": 16,                # optional: defaults to the items' sum
         "items": [
           {"name": "Differential calculus", "credits": 3,
            "kind": "subject",              # optional: subject (default) | elective | emphasis
            "category": "Science",          # optional: formation category
            "catalog_code": "MAT101",       # optional: otherwise matched by name
            "prerequisites": [],            # optional: names of items in earlier semesters
            "corequisites": [],             # optional: names of items in the same or earlier semesters
            "requirement": null}            # optional: free text, e.g. "60% of credits approved"
         ]}
      ]
    }

Names in ``prerequisites``/``corequisites`` are compared ignoring case, accents
and extra spaces, and must point to exactly one item of the plan.
"""
from datetime import datetime
from typing import Annotated, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

CODE_MAX = 40
NAME_MAX = 200
SEMESTERS_MAX = 20
ITEMS_MAX = 40
REFS_MAX = 10
CREDITS_MAX = 60

Credits = Annotated[int, Field(ge=0, le=CREDITS_MAX)]
ItemName = Annotated[str, Field(min_length=1, max_length=NAME_MAX)]
ItemKind = Literal["subject", "elective", "emphasis"]


class CurriculumItemIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: ItemName
    credits: Credits
    kind: ItemKind = "subject"
    category: Optional[Annotated[str, Field(max_length=60)]] = None
    catalog_code: Optional[Annotated[str, Field(min_length=1, max_length=CODE_MAX)]] = None
    prerequisites: Annotated[List[ItemName], Field(max_length=REFS_MAX)] = []
    corequisites: Annotated[List[ItemName], Field(max_length=REFS_MAX)] = []
    requirement: Optional[Annotated[str, Field(max_length=500)]] = None


class CurriculumSemesterIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    number: Annotated[int, Field(ge=1, le=SEMESTERS_MAX)]
    credit_limit: Optional[Credits] = None
    items: Annotated[List[CurriculumItemIn], Field(min_length=1, max_length=ITEMS_MAX)]


class CurriculumIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    program_code: Annotated[str, Field(min_length=1, max_length=CODE_MAX)]
    program_name: Annotated[str, Field(min_length=1, max_length=NAME_MAX)]
    version: Annotated[str, Field(min_length=1, max_length=CODE_MAX)]
    effective_from: Optional[Annotated[str, Field(max_length=CODE_MAX)]] = None
    total_credits: Optional[Annotated[int, Field(ge=0, le=1000)]] = None
    notes: Optional[Annotated[str, Field(max_length=2000)]] = None
    semesters: Annotated[List[CurriculumSemesterIn], Field(min_length=1, max_length=SEMESTERS_MAX)]


class ItemRef(BaseModel):
    id: int
    name: str


class CurriculumItemOut(BaseModel):
    id: int
    key: str  # stable across re-imports; used to store passed items
    name: str
    kind: str
    credits: int
    category: Optional[str] = None
    catalog_code: Optional[str] = None
    requirement: Optional[str] = None
    prerequisites: List[ItemRef]
    corequisites: List[ItemRef]


class CurriculumSemesterOut(BaseModel):
    number: int
    credit_limit: int
    credits: int  # sum of the items' credits
    items: List[CurriculumItemOut]


class CurriculumSummary(BaseModel):
    program_code: str
    program_name: str
    version: str
    effective_from: Optional[str] = None
    total_credits: Optional[int] = None  # as declared
    computed_credits: int                # sum of every item
    semester_count: int
    imported_at: Optional[datetime] = None


class CurriculumOut(CurriculumSummary):
    notes: Optional[str] = None
    semesters: List[CurriculumSemesterOut]


class UnmatchedItem(BaseModel):
    semester: int
    name: str
    catalog_code: Optional[str] = None  # the code given in the file, when it was unknown


class CurriculumImportReport(BaseModel):
    curriculum: CurriculumSummary
    items: int
    matched: int  # required subjects linked to a catalog subject
    unmatched: List[UnmatchedItem]
    ambiguous: List[UnmatchedItem]  # names shared by several catalog subjects
    declared_total: Optional[int] = None
    computed_total: int
