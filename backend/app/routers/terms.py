"""Academic terms: public list and creator-only activation."""
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.orm import Session

from app.auth import get_current_creator
from app.database import get_db
from app.models.profile import Profile
from app.models.term import Term
from app.schemas.course import TermList, TermOut

router = APIRouter(prefix="/terms", tags=["Terms"])

TermCode = Annotated[str, Path(min_length=1, max_length=20, description="Term code, e.g. 2027-1")]


def _term_list(db: Session) -> TermList:
    terms = db.query(Term).order_by(Term.code.desc()).all()
    active = next((t.code for t in terms if t.is_active), None)
    return TermList(
        active=active,
        terms=[TermOut(code=t.code, name=t.name, is_active=t.is_active) for t in terms],
    )


@router.get("", response_model=TermList)
def list_terms(db: Session = Depends(get_db)):
    """All academic terms, newest first, and the active one (public)."""
    return _term_list(db)


@router.post("/{code}/activate", response_model=TermList)
def activate_term(
    code: TermCode,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_creator),
):
    """Make ``code`` the only active term, in one transaction (creator only)."""
    term = db.query(Term).filter(Term.code == code).first()
    if term is None:
        raise HTTPException(status_code=404, detail=f"Term '{code}' not found")
    db.query(Term).filter(Term.id != term.id).update({Term.is_active: False}, synchronize_session=False)
    term.is_active = True
    db.commit()
    return _term_list(db)
