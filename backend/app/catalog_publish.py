"""Publish a catalog snapshot (openspec add-siga-ingestion, design decisions 5-6).

Operator commands, run where the backend's database settings are set::

    python -m app.catalog_publish validate SNAPSHOT.json
    python -m app.catalog_publish publish SNAPSHOT.json [--dry-run]
    python -m app.catalog_publish runs --term 2027-1
    python -m app.catalog_publish revert --term 2027-1

``publish`` validates, compares the snapshot with the term's groups by class
number (new, changed, unchanged, disappearing) and changes nothing until the
operator types the confirmation. It applies in one transaction: existing ids
are kept, disappeared groups become inactive (never deleted), and a record
with the previous state of everything changed makes ``revert`` possible.
Publishing the same snapshot twice changes nothing.

Names: an existing subject or teacher keeps its (accented) spelling when it
equals the snapshot's text ignoring case and accents; otherwise the snapshot's
text is stored as received.

Subject details (openspec add-course-metadata): a field the snapshot gives
replaces the stored catalog value, a field it leaves out keeps the stored
value, and a description a creator edited (source ``manual``) is never
overwritten. Reverting restores the previous details too.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from dataclasses import dataclass, field
from datetime import date, datetime, time, timezone
from typing import Callable, Dict, Iterable, List, Optional, Sequence, Tuple

from sqlalchemy.orm import Session, joinedload, selectinload

import app.models  # noqa: F401  (registers every model with SQLAlchemy)
from app.catalog_snapshot import Block, Group, Parsed, Report, SubjectDetails, clean_text, validate
from app.models.catalog_publication import CatalogPublication
from app.models.comment import Comment
from app.models.course import Course
from app.models.course_schedule import CourseSchedule
from app.models.schedule_instructor import ScheduleInstructor
from app.models.subject import SOURCE_CATALOG, SOURCE_MANUAL, Subject, SubjectCatalogCode
from app.models.teacher import Teacher
from app.models.term import Term
from app.text_search import fold, normalize_subject_name, subject_name_key

# More than this share of active groups disappearing needs a second confirmation.
DROP_CONFIRM_RATIO = 0.20
CONFIRM_WORD = "publish"

Key = Tuple[str, object]  # ("id", 12) for an existing row, ("new", ...) for one to create


class PublishError(Exception):
    """A user-facing refusal: printed as one line, exit status 1."""


# --- Planning ---------------------------------------------------------------

# Subject columns a publication may change and a revert restores.
SUBJECT_FIELDS = (
    "catalog_code", "name", "career", "area_code", "area_name", "credits", "description",
    "description_source", "attributes", "prerequisites", "prerequisite_codes",
)


def _detail_values(d: Optional[SubjectDetails], current: Optional[Subject]) -> Dict[str, object]:
    """Column values the snapshot's details ask for (only fields it gives)."""
    if d is None:
        return {}
    values: Dict[str, object] = {"area_code": d.area_code}
    if d.area_name is not None:
        values["area_name"] = d.area_name
    for name in ("credits", "prerequisites"):
        if name in d.given:
            values[name] = getattr(d, name)
    for name in ("attributes", "prerequisite_codes"):
        if name in d.given:
            values[name] = list(getattr(d, name) or ()) or None
    if "description" in d.given:
        source = current.description_source if current is not None else None
        if source == SOURCE_MANUAL:
            pass  # a creator's edit wins
        elif d.description is not None:
            values["description"], values["description_source"] = d.description, SOURCE_CATALOG
        elif source == SOURCE_CATALOG:
            values["description"], values["description_source"] = None, None
        # An empty catalog description never removes a suggested one.
    return values


class _Resolver:
    """Maps snapshot subjects and instructors to existing rows, without writing."""

    def __init__(self, db: Session, existing: Sequence[Course], groups: Dict[int, Group]):
        self.by_code: Dict[str, Subject] = {}
        for row in db.query(SubjectCatalogCode).options(joinedload(SubjectCatalogCode.subject)).all():
            if row.subject is not None:
                self.by_code[row.catalog_code] = row.subject
        self.by_name: Dict[str, Subject] = {}
        for s in db.query(Subject).order_by(Subject.id):
            if s.catalog_code and s.catalog_code not in self.by_code:
                self.by_code[s.catalog_code] = s
            self.by_name[s.normalized_name or subject_name_key(s.name)] = s

        # A manual subject (no catalog code) is reconciled with the catalog code
        # of its own groups when the names match ignoring case and accents.
        self.claims: Dict[str, Subject] = {}
        claimed: set = set()
        for course in existing:
            g, s = groups.get(course.code), course.subject_ref
            if (
                g is not None and s is not None and s.catalog_code is None and s.id not in claimed
                and g.catalog_code not in self.by_code and g.catalog_code not in self.claims
                and subject_name_key(s.name) == subject_name_key(g.name)
            ):
                self.claims[g.catalog_code] = s
                claimed.add(s.id)
        self.teachers: Dict[str, Teacher] = {}
        for t in db.query(Teacher).order_by(Teacher.id):
            self.teachers.setdefault(fold(t.full_name), t)
        # First spelling seen for each new teacher / subject.
        self.new_teachers: Dict[str, str] = {}
        self.subject_names: Dict[str, str] = {}

    def subject(self, code: str, name: Optional[str] = None) -> Optional[Subject]:
        s = self.by_code.get(code) or self.claims.get(code)
        if s is None and name:
            s = self.by_name.get(subject_name_key(name))
        return s

    def subject_key(self, g: Group) -> Key:
        s = self.subject(g.catalog_code, g.name)
        return ("id", s.id) if s is not None else ("new", subject_name_key(g.name))

    def subject_name(self, g: Group) -> str:
        norm = subject_name_key(g.name)
        if norm not in self.subject_names:
            s = self.subject(g.catalog_code, g.name)
            if s is not None and subject_name_key(s.name) == norm:
                self.subject_names[norm] = s.name
            else:
                self.subject_names[norm] = normalize_subject_name(g.name)
        return self.subject_names[norm]

    def teacher_key(self, name: str) -> Key:
        folded = fold(name)
        t = self.teachers.get(folded)
        if t is not None:
            return ("id", t.id)
        self.new_teachers.setdefault(folded, name)
        return ("new", folded)


def _primary(g: Group) -> Optional[str]:
    for b in g.blocks:
        if b.instructors:
            return b.instructors[0]
    return None


def _desired_state(g: Group, r: _Resolver) -> tuple:
    primary = _primary(g)
    blocks = tuple(
        (b.day, b.start_time, b.end_time, b.start_date, b.end_date, b.location,
         tuple(r.teacher_key(n) for n in b.instructors))
        for b in g.blocks
    )
    return (
        r.subject_key(g), r.subject_name(g), g.section, g.component, g.status, True,
        r.teacher_key(primary) if primary else None, blocks,
    )


def _current_state(c: Course) -> tuple:
    blocks = tuple(
        (s.day, s.start_time, s.end_time, s.start_date, s.end_date, s.location,
         tuple(("id", i.teacher_id) for i in sorted(s.instructors, key=lambda i: (i.position, i.id))))
        for s in sorted(c.schedules, key=lambda s: s.id)
    )
    return (
        ("id", c.subject_id), c.subject, c.section, c.component, c.status, bool(c.is_active),
        ("id", c.teacher_id) if c.teacher_id is not None else None, blocks,
    )


@dataclass
class Plan:
    term_code: str
    term: Optional[Term]
    parsed: Parsed
    resolver: _Resolver
    new: List[Group] = field(default_factory=list)
    changed: List[Tuple[Course, Group]] = field(default_factory=list)
    unchanged: List[Tuple[Course, Group]] = field(default_factory=list)
    inactivated: List[Course] = field(default_factory=list)
    active_before: int = 0
    subject_updates: List[Tuple[Subject, Dict[str, object]]] = field(default_factory=list)
    new_subjects: Dict[str, Tuple[Group, List[str]]] = field(default_factory=dict)
    new_aliases: List[Tuple[Subject, str]] = field(default_factory=list)

    @property
    def report(self) -> Report:
        return self.parsed.report

    @property
    def needs_drop_confirmation(self) -> bool:
        return self.active_before > 0 and len(self.inactivated) > DROP_CONFIRM_RATIO * self.active_before

    @property
    def has_changes(self) -> bool:
        return bool(
            self.new or self.changed or self.inactivated
            or self.subject_updates or self.new_aliases or self.term is None
        )

    def counts(self) -> Dict[str, int]:
        return {
            "new": len(self.new), "changed": len(self.changed), "unchanged": len(self.unchanged),
            "inactivated": len(self.inactivated), "active_before": self.active_before,
            "new_subjects": len(self.new_subjects), "updated_subjects": len(self.subject_updates),
            "new_teachers": len(self.resolver.new_teachers), "warnings": len(self.report.warnings),
        }


def _load_term_courses(db: Session, term: Optional[Term]) -> List[Course]:
    if term is None:
        return []
    return (
        db.query(Course)
        .options(
            joinedload(Course.subject_ref),
            selectinload(Course.schedules).selectinload(CourseSchedule.instructors),
        )
        .filter(Course.term_id == term.id)
        .all()
    )


def plan_publication(db: Session, parsed: Parsed) -> Plan:
    """Compare a validated snapshot with the catalog. Writes nothing."""
    if not parsed.report.ok or parsed.snapshot is None:
        raise PublishError("the snapshot did not pass validation")
    term_code = parsed.snapshot.term
    term = db.query(Term).filter(Term.code == term_code).first()
    existing = _load_term_courses(db, term)
    groups = {g.class_number: g for g in parsed.groups}
    resolver = _Resolver(db, existing, groups)
    plan = Plan(term_code=term_code, term=term, parsed=parsed, resolver=resolver)

    by_code = {c.code: c for c in existing}
    plan.active_before = sum(1 for c in existing if c.is_active)
    for g in parsed.groups:
        course = by_code.get(g.class_number)
        desired = _desired_state(g, resolver)
        if course is None:
            plan.new.append(g)
        elif _current_state(course) == desired:
            plan.unchanged.append((course, g))
        else:
            plan.changed.append((course, g))
    plan.inactivated = sorted(
        (c for c in existing if c.is_active and c.code not in groups), key=lambda c: c.code
    )

    # Subject rows to create or update (catalog code, name, career, aliases).
    career = clean_text(parsed.snapshot.career)
    seen_codes: set = set()
    pending_updates: Dict[int, Tuple[Subject, Dict[str, object]]] = {}
    seen_aliases: set = set()
    for g in parsed.groups:
        if g.catalog_code in seen_codes:
            continue
        seen_codes.add(g.catalog_code)
        norm = subject_name_key(g.name)
        s = resolver.subject(g.catalog_code, g.name)
        if s is None:
            if norm not in plan.new_subjects:
                plan.new_subjects[norm] = (g, [g.catalog_code])
            elif g.catalog_code not in plan.new_subjects[norm][1]:
                plan.new_subjects[norm][1].append(g.catalog_code)
            continue
        if g.catalog_code not in resolver.by_code and g.catalog_code not in seen_aliases:
            seen_aliases.add(g.catalog_code)
            plan.new_aliases.append((s, g.catalog_code))
        _, update = pending_updates.setdefault(s.id, (s, {}))
        if s.catalog_code is None and "catalog_code" not in update:
            update["catalog_code"] = g.catalog_code
        desired_name = resolver.subject_name(g)
        if s.name != desired_name:
            update["name"] = desired_name
        if s.career is None and career:
            update["career"] = career
        for attr, value in _detail_values(parsed.details.get(g.catalog_code), s).items():
            if getattr(s, attr) != value:
                update[attr] = value
    plan.subject_updates = [(s, u) for s, u in pending_updates.values() if u]
    return plan


# --- Applying ---------------------------------------------------------------

def _iso(value) -> Optional[str]:
    return value.isoformat() if value is not None else None


def _course_record(c: Course) -> dict:
    return {
        "id": c.id, "subject": c.subject, "subject_id": c.subject_id, "teacher_id": c.teacher_id,
        "section": c.section, "component": c.component, "status": c.status, "is_active": bool(c.is_active),
        "blocks": [
            {
                "day": s.day, "start_time": _iso(s.start_time), "end_time": _iso(s.end_time),
                "start_date": _iso(s.start_date), "end_date": _iso(s.end_date), "location": s.location,
                "instructors": [i.teacher_id for i in sorted(s.instructors, key=lambda i: (i.position, i.id))],
            }
            for s in sorted(c.schedules, key=lambda s: s.id)
        ],
    }


def _build_blocks(blocks: Iterable[Block], teacher: Callable[[str], Teacher]) -> List[CourseSchedule]:
    result = []
    for b in blocks:
        cs = CourseSchedule(
            day=b.day, start_time=b.start_time, end_time=b.end_time,
            start_date=b.start_date, end_date=b.end_date, location=b.location,
        )
        for pos, name in enumerate(b.instructors):
            cs.instructors.append(ScheduleInstructor(teacher=teacher(name), position=pos))
        result.append(cs)
    return result


def apply_plan(db: Session, plan: Plan, snapshot_sha256: str) -> CatalogPublication:
    """Write the plan in the caller's transaction (the caller commits)."""
    snap = plan.parsed.snapshot
    r = plan.resolver
    term = plan.term
    term_created = term is None
    if term_created:
        term = Term(code=plan.term_code, is_active=False)
        db.add(term)

    career = clean_text(snap.career)
    subjects: Dict[str, Subject] = {}
    for norm, (g, codes) in plan.new_subjects.items():
        details: Dict[str, object] = {}
        for code in codes:
            for attr, val in _detail_values(plan.parsed.details.get(code), None).items():
                if attr not in details or details[attr] is None:
                    details[attr] = val
        s = Subject(
            catalog_code=codes[0], name=normalize_subject_name(g.name), career=career,
            **details,
        )
        for code in codes:
            s.catalog_code_aliases.append(SubjectCatalogCode(catalog_code=code))
        subjects[norm] = s
        db.add(s)

    aliases_created: List[SubjectCatalogCode] = []
    for s, code in plan.new_aliases:
        alias = SubjectCatalogCode(subject=s, catalog_code=code)
        db.add(alias)
        aliases_created.append(alias)

    subject_prev = []
    for s, update in plan.subject_updates:
        subject_prev.append({"id": s.id, **{attr: getattr(s, attr) for attr in SUBJECT_FIELDS}})
        for attr, value in update.items():
            setattr(s, attr, value)

    teachers: Dict[str, Teacher] = {}

    def teacher(name: str) -> Teacher:
        folded = fold(name)
        existing = r.teachers.get(folded)
        if existing is not None:
            return existing
        if folded not in teachers:
            teachers[folded] = Teacher(full_name=r.new_teachers.get(folded, name))
            db.add(teachers[folded])
        return teachers[folded]

    def subject_of(g: Group) -> Subject:
        return r.subject(g.catalog_code, g.name) or subjects[subject_name_key(g.name)]

    created: List[Course] = []
    for g in plan.new:
        primary = _primary(g)
        course = Course(
            code=g.class_number, term=term, subject_ref=subject_of(g), subject=r.subject_name(g),
            section=g.section, component=g.component, status=g.status, is_active=True,
            teacher=teacher(primary) if primary else None,
        )
        course.schedules = _build_blocks(g.blocks, teacher)
        db.add(course)
        created.append(course)

    course_prev = []
    for course, g in plan.changed:
        course_prev.append(_course_record(course))
        primary = _primary(g)
        course.subject_ref = subject_of(g)
        course.subject = r.subject_name(g)
        course.section, course.component, course.status = g.section, g.component, g.status
        course.is_active = True
        course.teacher = teacher(primary) if primary else None
        course.schedules[:] = _build_blocks(g.blocks, teacher)
    for course in plan.inactivated:
        course_prev.append(_course_record(course))
        course.is_active = False

    db.flush()
    publication = CatalogPublication(
        term_id=term.id,
        source=snap.source[:40],
        snapshot_sha256=snapshot_sha256,
        extracted_at=(snap.extracted_at or "")[:40] or None,
        counts=plan.counts(),
        previous_state={
            "term_created": term_created,
            "courses_created": [c.id for c in created],
            "subjects_created": [s.id for s in subjects.values()],
            "aliases_created": [a.id for a in aliases_created],
            "teachers_created": [t.id for t in teachers.values()],
            "subjects": subject_prev,
            "courses": course_prev,
        },
    )
    db.add(publication)
    db.flush()
    return publication


# --- Reverting --------------------------------------------------------------

def _parse_t(value: Optional[str]) -> Optional[time]:
    return time.fromisoformat(value) if value else None


def _parse_d(value: Optional[str]) -> Optional[date]:
    return date.fromisoformat(value) if value else None


def latest_publication(db: Session, term: Term) -> Optional[CatalogPublication]:
    return (
        db.query(CatalogPublication)
        .filter(CatalogPublication.term_id == term.id, CatalogPublication.reverted_at.is_(None))
        .order_by(CatalogPublication.id.desc())
        .first()
    )


def revert_publication(db: Session, publication: CatalogPublication) -> Dict[str, int]:
    """Undo a publication in the caller's transaction. Returns what was done."""
    prev = publication.previous_state
    summary = {"restored": 0, "deleted": 0, "kept_inactive": 0}

    for record in prev["courses"]:
        course = db.get(Course, record["id"])
        if course is None:
            continue
        course.subject = record["subject"]
        course.subject_id = record["subject_id"]
        course.teacher_id = record["teacher_id"]
        course.section, course.component = record["section"], record["component"]
        course.status, course.is_active = record["status"], record["is_active"]
        course.schedules[:] = []
        for b in record["blocks"]:
            cs = CourseSchedule(
                day=b["day"], start_time=_parse_t(b["start_time"]), end_time=_parse_t(b["end_time"]),
                start_date=_parse_d(b["start_date"]), end_date=_parse_d(b["end_date"]), location=b["location"],
            )
            for pos, teacher_id in enumerate(b["instructors"]):
                cs.instructors.append(ScheduleInstructor(teacher_id=teacher_id, position=pos))
            course.schedules.append(cs)
        summary["restored"] += 1

    created_ids = prev["courses_created"]
    commented = {
        cid for (cid,) in db.query(Comment.course_id).filter(Comment.course_id.in_(created_ids)).distinct()
    } if created_ids else set()
    for cid in created_ids:
        course = db.get(Course, cid)
        if course is None:
            continue
        if cid in commented:
            # Comments must survive; the group stops being offered instead.
            course.is_active = False
            summary["kept_inactive"] += 1
        else:
            db.delete(course)
            summary["deleted"] += 1
    db.flush()

    for aid in prev.get("aliases_created", ()):
        alias = db.get(SubjectCatalogCode, aid)
        if alias is not None:
            db.delete(alias)
    db.flush()
    for record in prev["subjects"]:
        s = db.get(Subject, record["id"])
        if s is not None:
            # Records written before add-course-metadata hold only code, name and career.
            for attr in SUBJECT_FIELDS:
                if attr in record:
                    setattr(s, attr, record[attr])
    db.flush()
    for sid in prev["subjects_created"]:
        if db.query(Course.id).filter(Course.subject_id == sid).first() is None:
            s = db.get(Subject, sid)
            if s is not None:
                db.delete(s)
    for tid in prev["teachers_created"]:
        used = (
            db.query(Course.id).filter(Course.teacher_id == tid).first()
            or db.query(ScheduleInstructor.id).filter(ScheduleInstructor.teacher_id == tid).first()
        )
        if not used:
            t = db.get(Teacher, tid)
            if t is not None:
                db.delete(t)
    publication.reverted_at = datetime.now(timezone.utc)
    db.flush()
    return summary


# --- Operator CLI -----------------------------------------------------------

def load_snapshot(path: str) -> Tuple[Parsed, str]:
    try:
        with open(path, "rb") as fh:
            raw = fh.read()
    except OSError as exc:
        raise PublishError(f"cannot read {path}: {exc.strerror}") from exc
    try:
        data = json.loads(raw)
    except ValueError as exc:
        raise PublishError(f"{path} is not valid JSON: {exc}") from exc
    return validate(data), hashlib.sha256(raw).hexdigest()


def print_report(report: Report, out=None, limit: int = 30) -> None:
    out = out or sys.stdout
    for label, items in (("error", report.errors), ("warning", report.warnings)):
        for item in items[:limit]:
            print(f"  {label}: {item}", file=out)
        if len(items) > limit:
            print(f"  ... {len(items) - limit} more {label}s", file=out)
    print(f"Validation: {len(report.errors)} errors, {len(report.warnings)} warnings.", file=out)


def print_plan(plan: Plan, out=None, examples: int = 8) -> None:
    out = out or sys.stdout
    c = plan.counts()
    term_note = "" if plan.term is not None else " (new term, created inactive)"
    print(f"Term {plan.term_code}{term_note}: {c['active_before']} active groups now.", file=out)
    print(
        f"  new {c['new']}, changed {c['changed']}, unchanged {c['unchanged']}, "
        f"disappearing {c['inactivated']}", file=out,
    )
    print(
        f"  subjects: {c['new_subjects']} new, {c['updated_subjects']} updated; "
        f"teachers: {c['new_teachers']} new", file=out,
    )
    for g in plan.new[:examples]:
        print(f"  + {g.class_number} {g.name} {g.section or ''}", file=out)
    for course, g in plan.changed[:examples]:
        print(f"  ~ {course.code} {course.subject} (id {course.id})", file=out)
    for course in plan.inactivated[:examples]:
        print(f"  - {course.code} {course.subject} (id {course.id}) becomes inactive", file=out)


def ask(prompt: str) -> str:
    if not sys.stdin.isatty():
        raise PublishError("no terminal to confirm on: run this command interactively")
    return input(prompt)


def publish(db: Session, path: str, dry_run: bool, confirm: Callable[[str], str] = ask, out=None) -> int:
    out = out or sys.stdout
    parsed, sha = load_snapshot(path)
    print_report(parsed.report, out)
    if not parsed.report.ok:
        raise PublishError("publication refused: fix the errors above")
    plan = plan_publication(db, parsed)
    print_plan(plan, out)
    if not plan.has_changes:
        print("Nothing to publish: the catalog already matches this snapshot.", file=out)
        return 0
    if dry_run:
        print("Dry run: nothing was written.", file=out)
        return 0
    if confirm(f"Type '{CONFIRM_WORD}' to apply these changes: ").strip() != CONFIRM_WORD:
        print("Not confirmed: nothing was written.", file=out)
        return 1
    if plan.needs_drop_confirmation:
        word = f"drop {len(plan.inactivated)}"
        share = 100 * len(plan.inactivated) / plan.active_before
        answer = confirm(
            f"{len(plan.inactivated)} of {plan.active_before} active groups ({share:.0f} %) would stop "
            f"being offered. Type '{word}' to continue: "
        )
        if answer.strip() != word:
            print("Not confirmed: nothing was written.", file=out)
            return 1
    try:
        publication = apply_plan(db, plan, sha)
        db.commit()
    except Exception:
        db.rollback()
        raise
    print(f"Published as run {publication.id}.", file=out)
    return 0


def list_runs(db: Session, term_code: str, out=None) -> int:
    out = out or sys.stdout
    term = db.query(Term).filter(Term.code == term_code).first()
    if term is None:
        raise PublishError(f"term {term_code} does not exist")
    runs = (
        db.query(CatalogPublication).filter(CatalogPublication.term_id == term.id)
        .order_by(CatalogPublication.id).all()
    )
    if not runs:
        print(f"No publications for {term_code}.", file=out)
    for p in runs:
        state = f"reverted {p.reverted_at:%Y-%m-%d %H:%M}" if p.reverted_at else "live"
        c = p.counts
        print(
            f"  run {p.id}  {p.created_at:%Y-%m-%d %H:%M}  {p.source}  new {c.get('new')}, "
            f"changed {c.get('changed')}, inactivated {c.get('inactivated')}  [{state}]", file=out,
        )
    return 0


def revert(db: Session, term_code: str, confirm: Callable[[str], str] = ask, out=None) -> int:
    out = out or sys.stdout
    term = db.query(Term).filter(Term.code == term_code).first()
    if term is None:
        raise PublishError(f"term {term_code} does not exist")
    publication = latest_publication(db, term)
    if publication is None:
        raise PublishError(f"no live publication to revert for {term_code}")
    c = publication.counts
    print(
        f"Run {publication.id} ({publication.created_at:%Y-%m-%d %H:%M}): new {c.get('new')}, "
        f"changed {c.get('changed')}, inactivated {c.get('inactivated')}.", file=out,
    )
    if confirm("Type 'revert' to undo it: ").strip() != "revert":
        print("Not confirmed: nothing was written.", file=out)
        return 1
    try:
        summary = revert_publication(db, publication)
        db.commit()
    except Exception:
        db.rollback()
        raise
    print(
        f"Reverted run {publication.id}: {summary['restored']} groups restored, "
        f"{summary['deleted']} removed, {summary['kept_inactive']} kept inactive (they have comments).",
        file=out,
    )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m app.catalog_publish", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    v = sub.add_parser("validate", help="Check a snapshot and print the report.")
    v.add_argument("snapshot")
    p = sub.add_parser("publish", help="Show the differences and publish after confirmation.")
    p.add_argument("snapshot")
    p.add_argument("--dry-run", action="store_true", help="Show the differences and stop.")
    r = sub.add_parser("runs", help="List the publications of a term.")
    r.add_argument("--term", required=True)
    rv = sub.add_parser("revert", help="Undo the last publication of a term.")
    rv.add_argument("--term", required=True)
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        if args.command == "validate":
            parsed, _ = load_snapshot(args.snapshot)
            print_report(parsed.report)
            return 0 if parsed.report.ok else 1
        from app.database import SessionLocal

        with SessionLocal() as db:
            if args.command == "publish":
                return publish(db, args.snapshot, args.dry_run)
            if args.command == "runs":
                return list_runs(db, args.term)
            return revert(db, args.term)
    except PublishError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
