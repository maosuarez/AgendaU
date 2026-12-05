"""Subject detail and creator curation (openspec change add-course-metadata)."""
import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.orm import Session

from app.auth import get_current_creator
from app.database import get_db
from app.models.profile import Profile
from app.models.subject import SOURCE_MANUAL, Subject
from app.schemas.subject import (
    AreaOut, KeywordOut, PrerequisitesOut, SubjectCuration, SubjectDetail, SubjectLink,
)
from app.subject_details import prerequisite_links, replace_keywords

logger = logging.getLogger("app")

router = APIRouter(prefix="/subjects", tags=["Subjects"])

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
        id=s.id, name=s.name, catalog_code=s.catalog_code, career=s.career,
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
    return subject_detail(db, s)
