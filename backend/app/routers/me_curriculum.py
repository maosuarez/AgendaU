"""The signed-in user's study plan and passed items (openspec add-profile-curriculum).

Contents are never logged.
"""
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session, selectinload

from app.auth import get_current_user
from app.curricula import item_keys
from app.database import get_db
from app.models.curriculum import Curriculum, CurriculumSemester
from app.models.profile import Profile
from app.models.profile_curriculum import ProfileCurriculum
from app.schemas.profile_curriculum import MyCurriculumIn, MyCurriculumOut

logger = logging.getLogger("app")

router = APIRouter(prefix="/me/curriculum", tags=["My study plan"])


def _plan(db: Session, program_code: str, version: str) -> Optional[Curriculum]:
    return (
        db.query(Curriculum)
        .options(selectinload(Curriculum.semesters).selectinload(CurriculumSemester.items))
        .filter(Curriculum.program_code == program_code, Curriculum.version == version)
        .first()
    )


def _row(db: Session, profile_id: int) -> Optional[ProfileCurriculum]:
    return db.query(ProfileCurriculum).filter(ProfileCurriculum.profile_id == profile_id).first()


def _out(row: ProfileCurriculum, available: bool) -> MyCurriculumOut:
    return MyCurriculumOut(
        program_code=row.program_code, version=row.version, available=available,
        passed_keys=list(row.passed_keys or []), updated_at=row.updated_at,
    )


@router.get("", response_model=Optional[MyCurriculumOut])
def get_my_curriculum(current_user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    """The chosen plan and passed item keys, or null when none was chosen."""
    row = _row(db, current_user.id)
    if row is None:
        return None
    exists = db.query(Curriculum.id).filter(
        Curriculum.program_code == row.program_code, Curriculum.version == row.version
    ).first() is not None
    return _out(row, exists)


@router.put("", response_model=MyCurriculumOut)
def put_my_curriculum(
    body: MyCurriculumIn,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Chooses (or replaces) the plan and its passed items; keys not in the plan are dropped."""
    program_code, version = body.program_code.strip(), body.version.strip()
    plan = _plan(db, program_code, version)
    if plan is None:
        raise HTTPException(status_code=404, detail="Study plan not found")
    valid = set(item_keys(plan).values())
    passed = list(dict.fromkeys(k for k in body.passed_keys if k in valid))

    row = _row(db, current_user.id)
    if row is None:
        row = ProfileCurriculum(profile_id=current_user.id)
        db.add(row)
    row.program_code, row.version, row.passed_keys = program_code, version, passed
    try:
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Could not save the user's study plan")
        raise HTTPException(status_code=500, detail="Internal server error")
    db.refresh(row)
    return _out(row, True)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_curriculum(current_user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    """Forgets the chosen plan and passed items."""
    db.query(ProfileCurriculum).filter(ProfileCurriculum.profile_id == current_user.id).delete()
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
