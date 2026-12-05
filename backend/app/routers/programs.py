"""Program elective lists: creator import and public listing (openspec add-elective-explorer)."""
import logging
from typing import Annotated, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from app.auth import get_current_creator
from app.database import get_db
from app.models.profile import Profile
from app.models.program import Program, ProgramElective
from app.models.subject import Subject
from app.schemas.program import CategoryOut, ProgramImportReport, ProgramIn, ProgramOut

logger = logging.getLogger("app")

router = APIRouter(prefix="/programs", tags=["Programs"])

ProgramCode = Annotated[str, Path(min_length=1, max_length=40)]


def program_out(p: Program) -> ProgramOut:
    counts: Dict[str, int] = {}
    for e in p.electives:
        counts[e.category] = counts.get(e.category, 0) + 1
    return ProgramOut(
        code=p.code, name=p.name, version=p.version, imported_at=p.imported_at,
        categories=[
            CategoryOut(name=c["name"], required_credits=c.get("required_credits"), count=counts.get(c["name"], 0))
            for c in p.categories
        ],
    )


@router.get("", response_model=List[ProgramOut])
def list_programs(db: Session = Depends(get_db)):
    """Programs with an imported list (public), by name."""
    programs = db.query(Program).options(selectinload(Program.electives)).order_by(Program.name).all()
    return [program_out(p) for p in programs]


@router.put("/{code}", response_model=ProgramImportReport)
def import_program(
    code: ProgramCode,
    body: ProgramIn,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_creator),
):
    """
    Creates or replaces a program's elective list (creator only). Codes absent
    from the catalog are reported and skipped; the rest is imported.
    """
    if body.code != code:
        raise HTTPException(status_code=400, detail="The program code in the file does not match the URL.")
    names = [c.name.strip() for c in body.categories]
    if len(set(names)) != len(names):
        raise HTTPException(status_code=400, detail="Category names must be unique within a program.")
    wanted = {c.strip() for cat in body.categories for c in cat.codes if c.strip()}
    known = {
        c for (c,) in db.query(Subject.catalog_code).filter(Subject.catalog_code.in_(wanted))
    } if wanted else set()

    program = db.query(Program).filter(Program.code == code).first()
    if program is None:
        program = Program(code=code)
        db.add(program)
    program.name = body.name.strip()
    program.version = (body.version or "").strip() or None
    program.categories = [{"name": n, "required_credits": c.required_credits} for n, c in zip(names, body.categories)]
    program.electives[:] = []
    db.flush()  # remove the old rows before inserting the new ones (unique constraint)
    unknown: List[str] = []
    imported = 0
    for name, cat in zip(names, body.categories):
        seen = set()
        for raw in cat.codes:
            c = raw.strip()
            if not c or c in seen:
                continue
            seen.add(c)
            if c not in known:
                if c not in unknown:
                    unknown.append(c)
                continue
            program.electives.append(ProgramElective(category=name, catalog_code=c))
            imported += 1
    program.imported_at = func.now()
    try:
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Could not import the program list")
        raise HTTPException(status_code=500, detail="Internal server error")
    db.refresh(program)
    return ProgramImportReport(program=program_out(program), imported=imported, unknown_codes=unknown)


@router.delete("/{code}")
def delete_program(code: ProgramCode, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_creator)):
    """Removes a program and its list (creator only)."""
    program = db.query(Program).filter(Program.code == code).first()
    if program is None:
        raise HTTPException(status_code=404, detail="Program not found")
    db.delete(program)
    db.commit()
    return {"detail": "Program deleted"}
