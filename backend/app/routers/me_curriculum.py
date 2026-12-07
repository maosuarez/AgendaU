"""The signed-in user's study plan and passed items (openspec add-profile-curriculum),
plus passed subjects outside the plan (study-plan-admin-and-passed-subjects).

Contents are never logged.
"""
import logging
from typing import Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session, selectinload

from app.auth import get_current_user
from app.curricula import item_keys
from app.database import get_db
from app.models.curriculum import KIND_ELECTIVE, KIND_EMPHASIS, Curriculum, CurriculumSemester
from app.models.profile import Profile
from app.models.profile_curriculum import ProfileCurriculum
from app.models.subject import Subject, SubjectCatalogCode
from app.schemas.profile_curriculum import ExtraSubjectIn, ExtraSubjectOut, MyCurriculumIn, MyCurriculumOut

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
        passed_keys=list(row.passed_keys or []),
        extra_subjects=[ExtraSubjectOut(**e) for e in (row.extra_subjects or [])],
        updated_at=row.updated_at,
    )


def _resolve_codes(db: Session, codes: List[str]) -> Dict[str, Tuple[str, str]]:
    """Given code -> (canonical catalog code, catalog name), for codes in the catalog."""
    wanted = {c for c in codes if c}
    if not wanted:
        return {}
    found: Dict[str, Tuple[str, str]] = {}
    for s in db.query(Subject).filter(Subject.catalog_code.in_(wanted)).all():
        found[s.catalog_code] = (s.catalog_code, s.name)
    rest = wanted - found.keys()
    if rest:
        rows = (
            db.query(SubjectCatalogCode.catalog_code, Subject)
            .join(Subject, Subject.id == SubjectCatalogCode.subject_id)
            .filter(SubjectCatalogCode.catalog_code.in_(rest))
            .all()
        )
        for alias, s in rows:
            found[alias] = (s.catalog_code or alias, s.name)
    return found


def _clean_extras(db: Session, plan: Curriculum, extras: List[ExtraSubjectIn]) -> List[dict]:
    """Catalog subjects only, canonical, not plan items, no duplicates; one subject per slot."""
    keys = item_keys(plan)
    plan_codes = {i.catalog_code for s in plan.semesters for i in s.items if i.catalog_code}
    slots = {keys[i.id] for s in plan.semesters for i in s.items if i.kind in (KIND_ELECTIVE, KIND_EMPHASIS)}
    resolved = _resolve_codes(db, [e.catalog_code.strip() for e in extras])
    seen_codes, used_slots, out = set(), set(), []
    for e in extras:
        hit = resolved.get(e.catalog_code.strip())
        if hit is None:
            continue
        code, name = hit
        if code in plan_codes or code in seen_codes:
            continue
        seen_codes.add(code)
        slot = e.slot_key if e.slot_key in slots and e.slot_key not in used_slots else None
        if slot:
            used_slots.add(slot)
        out.append({"catalog_code": code, "name": name, "slot_key": slot})
    return out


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
    extras = _clean_extras(db, plan, body.extra_subjects)
    # A slot filled with a subject counts as passed.
    slot_keys = [e["slot_key"] for e in extras if e["slot_key"]]
    passed = list(dict.fromkeys(k for k in [*body.passed_keys, *slot_keys] if k in valid))

    row = _row(db, current_user.id)
    if row is None:
        row = ProfileCurriculum(profile_id=current_user.id)
        db.add(row)
    row.program_code, row.version, row.passed_keys = program_code, version, passed
    row.extra_subjects = extras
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
