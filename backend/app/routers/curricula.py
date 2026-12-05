"""Study plans: public reading, creator import and removal (openspec add-curricula)."""
import logging
from typing import Annotated, List

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.orm import Session, selectinload

from app.auth import get_current_creator
from app.curricula import CurriculumError, curriculum_out, curriculum_summary, import_curriculum, import_report
from app.database import get_db
from app.models.curriculum import Curriculum, CurriculumSemester
from app.models.profile import Profile
from app.schemas.curriculum import CurriculumImportReport, CurriculumIn, CurriculumOut, CurriculumSummary

logger = logging.getLogger("app")

router = APIRouter(prefix="/curricula", tags=["Curricula"])

PathCode = Annotated[str, Path(min_length=1, max_length=40)]


def _load(db: Session, program_code: str, version: str) -> Curriculum:
    curriculum = (
        db.query(Curriculum)
        .options(selectinload(Curriculum.semesters).selectinload(CurriculumSemester.items))
        .filter(Curriculum.program_code == program_code, Curriculum.version == version)
        .first()
    )
    if curriculum is None:
        raise HTTPException(status_code=404, detail="Study plan not found")
    return curriculum


@router.get("", response_model=List[CurriculumSummary])
def list_curricula(db: Session = Depends(get_db)):
    """Stored study plans (public), by program and version."""
    plans = (
        db.query(Curriculum)
        .options(selectinload(Curriculum.semesters).selectinload(CurriculumSemester.items))
        .order_by(Curriculum.program_name, Curriculum.program_code, Curriculum.version)
        .all()
    )
    return [curriculum_summary(c) for c in plans]


@router.get("/{program_code}/{version}", response_model=CurriculumOut)
def get_curriculum(program_code: PathCode, version: PathCode, db: Session = Depends(get_db)):
    """One study plan in full (public)."""
    return curriculum_out(_load(db, program_code, version))


@router.put("/{program_code}/{version}", response_model=CurriculumImportReport)
def put_curriculum(
    program_code: PathCode,
    version: PathCode,
    body: CurriculumIn,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_creator),
):
    """Creates or replaces a study plan (creator only) and reports catalog matches."""
    if body.program_code.strip() != program_code or body.version.strip() != version:
        raise HTTPException(status_code=400, detail="The program code and version in the file do not match the URL.")
    try:
        result = import_curriculum(db, body)
        report = import_report(result)
        db.commit()
    except CurriculumError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception:
        db.rollback()
        logger.exception("Could not import the study plan")
        raise HTTPException(status_code=500, detail="Internal server error")
    return report


@router.delete("/{program_code}/{version}")
def delete_curriculum(
    program_code: PathCode,
    version: PathCode,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_creator),
):
    """Removes a study plan (creator only)."""
    db.delete(_load(db, program_code, version))
    db.commit()
    return {"detail": "Study plan deleted"}
