"""Subject detail and creator curation (openspec change add-course-metadata)."""
import logging
from typing import Annotated

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from sqlalchemy.orm import Session

from app import subject_search
from app.auth import get_current_creator
from app.catalog import resolve_term
from app.database import get_db
from app.models.profile import Profile
from app.models.subject import SOURCE_MANUAL, Subject
from app.schemas.subject import (
    SEARCH_PAGE_SIZE_MAX, SEARCH_QUERY_MAX, AreaCount, AreaList, AreaOut, AttributeFacet, KeywordOut,
    PrerequisitesOut, SearchFacets, SearchItem, SearchResponse, SubjectCuration, SubjectDetail, SubjectLink,
    SuggestionFile, SuggestionReport,
)
from app.subject_details import apply_suggestions, prerequisite_links, replace_keywords

logger = logging.getLogger("app")

router = APIRouter(prefix="/subjects", tags=["Subjects"])
areas_router = APIRouter(tags=["Subjects"])

DESCRIPTION_SNIPPET = 240
TermQuery = Annotated[Optional[str], Query(min_length=1, max_length=20, description="Term code; the active term when omitted")]

SubjectId = Annotated[int, Path(ge=1, description="Subject ID")]


def subject_detail(db: Session, s: Subject) -> SubjectDetail:
    prerequisites = None
    if s.prerequisites or s.prerequisite_codes:
        prerequisites = PrerequisitesOut(
            text=s.prerequisites,
            links=[SubjectLink(subject_id=p.id, name=p.name, catalog_code=p.catalog_code)
                   for p in prerequisite_links(db, s)],
        )
    return SubjectDetail(
        id=s.id, name=s.name, catalog_code=s.catalog_code, catalog_codes=s.all_catalog_codes, career=s.career,
        area=AreaOut(code=s.area_code, name=s.area_name) if s.area_code else None,
        credits=s.credits, description=s.description,
        description_source=s.description_source if s.description else None,
        attributes=list(s.attributes or []),
        keywords=[KeywordOut(keyword=k.keyword, source=k.source) for k in s.keywords],
        prerequisites=prerequisites,
    )


def get_subject_or_404(db: Session, subject_id: int) -> Subject:
    s = db.get(Subject, subject_id)
    if s is None:
        raise HTTPException(status_code=404, detail="Subject not found")
    return s


def _snippet(text: Optional[str]) -> Optional[str]:
    if not text or len(text) <= DESCRIPTION_SNIPPET:
        return text
    return text[:DESCRIPTION_SNIPPET].rsplit(" ", 1)[0] + "…"


def search_item(hit: subject_search.Hit) -> SearchItem:
    d = hit.doc
    return SearchItem(
        subject_id=d.subject_id, name=d.name, catalog_code=d.catalog_code, catalog_codes=list(d.catalog_codes),
        area=AreaOut(code=d.area_code, name=d.area_name) if d.area_code else None,
        credits=d.credits, attributes=list(d.attributes), description=_snippet(d.description),
        group_count=d.group_count, score=hit.score, reasons=list(hit.reasons),
    )


@router.get("/search", response_model=SearchResponse)
def search_subjects(
    q: Annotated[Optional[str], Query(max_length=SEARCH_QUERY_MAX)] = None,
    term: TermQuery = None,
    area: Annotated[Optional[str], Query(max_length=20)] = None,
    attribute: Annotated[Optional[str], Query(max_length=100)] = None,
    credits: Annotated[Optional[int], Query(ge=0, le=60)] = None,
    career: Annotated[Optional[str], Query(max_length=20)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=SEARCH_PAGE_SIZE_MAX)] = 25,
    db: Session = Depends(get_db),
):
    """
    Public search of the term's offered subjects by words in their name,
    keywords, area, attributes and description, ignoring case and accents.
    Every query word must match; results are ranked (name > keyword > area or
    attribute > description) and say where they matched. Filters on data a
    subject lacks exclude it. ``facets`` describe the whole term.
    """
    selected = resolve_term(db, term)
    index = subject_search.term_index(db, selected.id)
    hits = index.search(q=q, area=area, attribute=attribute, credits=credits, career=career)
    attrs, credit_values = subject_search.facets(index.docs)
    start = (page - 1) * page_size
    return SearchResponse(
        term=selected.code, total=len(hits), page=page, page_size=page_size,
        items=[search_item(h) for h in hits[start:start + page_size]],
        facets=SearchFacets(attributes=[AttributeFacet(name=a, count=n) for a, n in attrs], credits=credit_values),
    )


@areas_router.get("/areas", response_model=AreaList)
def list_areas(term: TermQuery = None, db: Session = Depends(get_db)):
    """Areas of the term's offered subjects with their subject counts (public)."""
    selected = resolve_term(db, term)
    index = subject_search.term_index(db, selected.id)
    return AreaList(
        term=selected.code,
        areas=[AreaCount(code=c, name=n, count=k) for c, n, k in subject_search.areas(index)],
    )


@router.post("/suggestions", response_model=SuggestionReport)
def import_suggestions(
    body: SuggestionFile,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_creator),
):
    """
    Imports a reviewed suggestion file (creator only). Keywords are added with
    source ``suggested``; a description is set only where none exists; manual
    values never change. Unknown catalog codes are reported, not fatal.
    """
    report = apply_suggestions(db, body.suggestions)
    try:
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Could not import keyword suggestions")
        raise HTTPException(status_code=500, detail="Internal server error")
    subject_search.invalidate()
    return SuggestionReport(**report)


# Detail routes stay last: "/subjects/{subject_id}" would otherwise capture fixed paths.

@router.get("/{subject_id}", response_model=SubjectDetail)
def get_subject(subject_id: SubjectId, db: Session = Depends(get_db)):
    """Descriptive data of a subject (public). Missing data is ``null``, never invented."""
    return subject_detail(db, get_subject_or_404(db, subject_id))


@router.put("/{subject_id}/curation", response_model=SubjectDetail)
def curate_subject(
    subject_id: SubjectId,
    body: SubjectCuration,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_creator),
):
    """Creator edits of the description and keywords; publications never overwrite them."""
    s = get_subject_or_404(db, subject_id)
    fields = body.model_fields_set
    if "description" in fields:
        text = (body.description or "").strip()
        if text:
            s.description, s.description_source = text, SOURCE_MANUAL
        elif s.description_source == SOURCE_MANUAL:
            s.description, s.description_source = None, None
    if "keywords" in fields:
        replace_keywords(s, body.keywords or [])
    try:
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Could not save the subject curation")
        raise HTTPException(status_code=500, detail="Internal server error")
    db.refresh(s)
    subject_search.invalidate()
    return subject_detail(db, s)
