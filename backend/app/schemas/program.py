"""Program elective lists (openspec change add-elective-explorer).

File format a creator imports with ``PUT /programs/{code}``. Each installation
prepares it from its own curriculum documents; it holds no student data::

    {
      "code": "ING-SIS",                  # program code (also in the URL)
      "name": "Systems Engineering",
      "version": "2026 plan",             # optional, shown to students
      "categories": [
        {"name": "Professional electives", "required_credits": 12,
         "codes": ["ING20", "ADM10"]}      # subject catalog codes
      ]
    }
"""
from datetime import datetime
from typing import Annotated, List, Optional

from pydantic import BaseModel, ConfigDict, Field

CODE_MAX = 40
CATEGORIES_MAX = 20
CODES_MAX = 1000

CatalogCode = Annotated[str, Field(min_length=1, max_length=CODE_MAX)]


class CategoryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, Field(min_length=1, max_length=100)]
    required_credits: Optional[Annotated[int, Field(ge=0, le=300)]] = None
    codes: Annotated[List[CatalogCode], Field(max_length=CODES_MAX)]


class ProgramIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: Annotated[str, Field(min_length=1, max_length=CODE_MAX)]
    name: Annotated[str, Field(min_length=1, max_length=200)]
    version: Optional[Annotated[str, Field(max_length=40)]] = None
    categories: Annotated[List[CategoryIn], Field(min_length=1, max_length=CATEGORIES_MAX)]


class CategoryOut(BaseModel):
    name: str
    required_credits: Optional[int] = None
    count: int


class ProgramOut(BaseModel):
    code: str
    name: str
    version: Optional[str] = None
    imported_at: datetime
    categories: List[CategoryOut]


class ProgramImportReport(BaseModel):
    program: ProgramOut
    imported: int
    # Codes absent from the catalog: reported, not stored.
    unknown_codes: List[str]
