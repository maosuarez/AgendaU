"""Catalog helpers: active term resolution and subject lookup.

Course groups must belong to a term and a subject. Routers set both
explicitly; the ``before_flush`` listener below fills them for any other
code path that builds a ``Course`` directly (tests, CLI, fixtures), so a
group can never be stored without them.
"""
from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.models.course import Course
from app.models.subject import Subject, SubjectCatalogCode
from app.models.term import Term
from app.text_search import normalize_subject_name, subject_name_key


def default_term_code(today: Optional[date] = None) -> str:
    """Term code for a fresh installation: ``YYYY-1`` (Jan-Jun) or ``YYYY-2``."""
    today = today or date.today()
    return f"{today.year}-{1 if today.month <= 6 else 2}"


def get_active_term(db: Session, create: bool = False, flush: bool = True) -> Optional[Term]:
    """Return the active term; with ``create``, make one on an empty catalog."""
    term = db.query(Term).filter(Term.is_active.is_(True)).first()
    if term is None and create:
        code = default_term_code()
        # Reuse an inactive term with that code rather than violating uniqueness.
        term = db.query(Term).filter(Term.code == code).first()
        if term is None:
            term = Term(code=code)
            db.add(term)
        term.is_active = True
        if flush:
            db.flush()
    return term


def resolve_term(db: Session, code: Optional[str]) -> Term:
    """Term named by ``code``, or the active one. 404 if it does not exist."""
    if code:
        term = db.query(Term).filter(Term.code == code).first()
        if term is None:
            raise HTTPException(status_code=404, detail=f"Term '{code}' not found")
        return term
    term = get_active_term(db, create=True)
    return term


def ensure_catalog_code(db: Session, subject: Subject, catalog_code: Optional[str]) -> None:
    """Register ``catalog_code`` as an alias of ``subject`` if not already present."""
    if not catalog_code:
        return
    if any(a.catalog_code == catalog_code for a in (subject.catalog_code_aliases or [])):
        return
    existing = db.query(SubjectCatalogCode).filter(SubjectCatalogCode.catalog_code == catalog_code).first()
    if existing is None:
        subject.catalog_code_aliases.append(SubjectCatalogCode(catalog_code=catalog_code))


def get_or_create_subject_by_name(db: Session, name: str, flush: bool = True) -> Subject:
    """Canonical subject matching ``name`` ignoring case, accents and extra spaces."""
    key = subject_name_key(name)
    subject = db.query(Subject).filter(Subject.normalized_name == key).first()
    if subject is None:
        subject = Subject(name=normalize_subject_name(name))
        db.add(subject)
        if flush:
            db.flush()
    return subject


@event.listens_for(Session, "before_flush")
def _fill_course_term_and_subject(session: Session, flush_context, instances) -> None:
    new_subjects_in_session = [o for o in session.new if isinstance(o, Subject)]
    for s in new_subjects_in_session:
        if not s.normalized_name and s.name:
            s.normalized_name = subject_name_key(s.name)
        if s.catalog_code and not any(a.catalog_code == s.catalog_code for a in (s.catalog_code_aliases or [])):
            # Only add if not already pending in session.new
            already = any(
                isinstance(o, SubjectCatalogCode) and o.catalog_code == s.catalog_code
                for o in session.new
            )
            if not already:
                s.catalog_code_aliases.append(SubjectCatalogCode(catalog_code=s.catalog_code))

    pending = [o for o in session.new if isinstance(o, Course)]
    if not pending:
        return
    # No flush is allowed here; new terms/subjects are added to the session
    # and inserted by this same flush, ordered by their relationships.
    term: Optional[Term] = None
    new_subjects: dict[str, Subject] = {
        s.normalized_name: s for s in new_subjects_in_session if s.normalized_name
    }
    for course in pending:
        if course.term_id is None and course.term is None:
            if term is None:
                term = get_active_term(session, create=True, flush=False)
            course.term = term
        if course.subject_id is None and course.subject_ref is None and course.subject:
            key = subject_name_key(course.subject)
            subject = new_subjects.get(key)
            if subject is None:
                subject = get_or_create_subject_by_name(session, course.subject, flush=False)
                new_subjects[key] = subject
            course.subject_ref = subject
