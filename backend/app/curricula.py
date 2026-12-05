"""Study plan import and read model (openspec add-curricula).

``import_curriculum`` validates a plan file, matches its subjects to the
catalog and replaces any stored plan with the same program code and version.
It only flushes: the caller commits (API, ``import``) or rolls back (``validate``).
Structural errors raise ``CurriculumError``; catalog gaps are reported.
"""
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.curriculum import KIND_SUBJECT, Curriculum, CurriculumItem, CurriculumSemester
from app.models.subject import Subject, SubjectCatalogCode
from app.schemas.curriculum import (
    CurriculumImportReport,
    CurriculumIn,
    CurriculumItemOut,
    CurriculumOut,
    CurriculumSemesterOut,
    CurriculumSummary,
    ItemRef,
    UnmatchedItem,
)
from app.text_search import fold

ERRORS_SHOWN = 10


class CurriculumError(Exception):
    """The file is structurally wrong; the message lists what to fix."""


def name_key(name: str) -> str:
    """Compares names ignoring case, accents and extra spaces."""
    return " ".join(fold(name).split())


@dataclass
class ImportResult:
    curriculum: Curriculum
    items: int = 0
    matched: int = 0
    unmatched: List[UnmatchedItem] = field(default_factory=list)
    ambiguous: List[UnmatchedItem] = field(default_factory=list)


Position = Tuple[int, int]  # (semester index, item index) in the file


def _check_structure(body: CurriculumIn) -> Tuple[List[int], Dict[Position, Tuple[List[Position], List[Position]]]]:
    """Credit limits per semester and resolved references, or CurriculumError."""
    errors: List[str] = []
    seen = set()
    for s in body.semesters:
        if s.number in seen:
            errors.append(f"Semester {s.number} appears more than once.")
        seen.add(s.number)

    limits: List[int] = []
    for s in body.semesters:
        total = sum(i.credits for i in s.items)
        limit = total if s.credit_limit is None else s.credit_limit
        if total > limit:
            errors.append(f"Semester {s.number}: its items add up to {total} credits, over its limit of {limit}.")
        limits.append(limit)

    index: Dict[str, List[Position]] = {}
    for si, s in enumerate(body.semesters):
        for ii, item in enumerate(s.items):
            index.setdefault(name_key(item.name), []).append((si, ii))

    refs: Dict[Position, Tuple[List[Position], List[Position]]] = {}
    for si, s in enumerate(body.semesters):
        for ii, item in enumerate(s.items):
            resolved: List[List[Position]] = [[], []]
            for slot, (label, names) in enumerate((("prerequisite", item.prerequisites), ("corequisite", item.corequisites))):
                for ref in names:
                    where = f"Semester {s.number}, '{item.name}': {label} '{ref}'"
                    hits = index.get(name_key(ref), [])
                    if not hits:
                        errors.append(f"{where} matches no item of the plan.")
                        continue
                    if len(hits) > 1:
                        errors.append(f"{where} matches several items; names used as references must be unique.")
                        continue
                    target = hits[0]
                    if target == (si, ii):
                        errors.append(f"{where} refers to the item itself.")
                        continue
                    target_number = body.semesters[target[0]].number
                    if label == "prerequisite" and target_number >= s.number:
                        errors.append(f"{where} is in semester {target_number}; a prerequisite must be in an earlier semester.")
                        continue
                    if label == "corequisite" and target_number > s.number:
                        errors.append(f"{where} is in semester {target_number}; a corequisite must be in the same or an earlier semester.")
                        continue
                    if target not in resolved[slot]:
                        resolved[slot].append(target)
            refs[(si, ii)] = (resolved[0], resolved[1])

    if errors:
        more = f" (and {len(errors) - ERRORS_SHOWN} more)" if len(errors) > ERRORS_SHOWN else ""
        raise CurriculumError(" ".join(errors[:ERRORS_SHOWN]) + more)
    return limits, refs


def import_curriculum(db: Session, body: CurriculumIn) -> ImportResult:
    limits, refs = _check_structure(body)

    # Catalog lookup: subjects with a code (including aliases), and by normalized name.
    by_code: Dict[str, str] = {}
    by_name: Dict[str, List[str]] = {}
    subjects_by_id = {s.id: s for s in db.query(Subject).all()}
    for s in subjects_by_id.values():
        if s.catalog_code:
            by_code[s.catalog_code] = s.catalog_code
            codes = by_name.setdefault(name_key(s.name), [])
            if s.catalog_code not in codes:
                codes.append(s.catalog_code)
    for alias in db.query(SubjectCatalogCode).all():
        s = subjects_by_id.get(alias.subject_id)
        if s is not None:
            by_code[alias.catalog_code] = s.catalog_code or alias.catalog_code
            codes = by_name.setdefault(name_key(s.name), [])
            canonical_code = s.catalog_code or alias.catalog_code
            if canonical_code not in codes:
                codes.append(canonical_code)

    program_code, version = body.program_code.strip(), body.version.strip()
    existing = (
        db.query(Curriculum)
        .filter(Curriculum.program_code == program_code, Curriculum.version == version)
        .first()
    )
    if existing is not None:
        db.delete(existing)
        db.flush()  # free the unique (program_code, version) before inserting

    curriculum = Curriculum(
        program_code=program_code,
        program_name=body.program_name.strip(),
        version=version,
        effective_from=(body.effective_from or "").strip() or None,
        total_credits=body.total_credits,
        notes=(body.notes or "").strip() or None,
    )
    result = ImportResult(curriculum=curriculum)
    created: Dict[Position, CurriculumItem] = {}
    for si, (s, limit) in enumerate(zip(body.semesters, limits)):
        semester = CurriculumSemester(number=s.number, credit_limit=limit)
        curriculum.semesters.append(semester)
        for ii, item in enumerate(s.items):
            code: Optional[str] = None
            if item.kind == KIND_SUBJECT:
                if item.catalog_code:
                    if item.catalog_code in by_code:
                        code = by_code[item.catalog_code]
                    else:
                        result.unmatched.append(UnmatchedItem(semester=s.number, name=item.name, catalog_code=item.catalog_code))
                else:
                    hits = by_name.get(name_key(item.name), [])
                    if len(hits) == 1:
                        code = hits[0]
                    elif hits:
                        result.ambiguous.append(UnmatchedItem(semester=s.number, name=item.name))
                    else:
                        result.unmatched.append(UnmatchedItem(semester=s.number, name=item.name))
                if code:
                    result.matched += 1
            row = CurriculumItem(
                position=ii,
                name=item.name.strip(),
                kind=item.kind,
                credits=item.credits,
                category=(item.category or "").strip() or None,
                catalog_code=code,
                requirement_text=(item.requirement or "").strip() or None,
                prerequisite_ids=[],
                corequisite_ids=[],
            )
            semester.items.append(row)
            created[(si, ii)] = row
            result.items += 1
    db.add(curriculum)
    db.flush()  # assign item ids

    for pos, (pre, co) in refs.items():
        created[pos].prerequisite_ids = [created[p].id for p in pre]
        created[pos].corequisite_ids = [created[p].id for p in co]
    db.flush()
    return result


def computed_credits(c: Curriculum) -> int:
    return sum(i.credits for s in c.semesters for i in s.items)


def curriculum_summary(c: Curriculum) -> CurriculumSummary:
    return CurriculumSummary(
        program_code=c.program_code, program_name=c.program_name, version=c.version,
        effective_from=c.effective_from, total_credits=c.total_credits,
        computed_credits=computed_credits(c), semester_count=len(c.semesters), imported_at=c.imported_at,
    )


def item_keys(c: Curriculum) -> Dict[int, str]:
    """Stable key per item id: its catalog code, else semester + folded name + occurrence.

    Keys survive a re-import of the plan and match across versions of a program
    where subjects coincide (openspec add-profile-curriculum).
    """
    keys: Dict[int, str] = {}
    for s in c.semesters:
        seen: Dict[str, int] = {}
        for i in s.items:
            if i.catalog_code:
                keys[i.id] = i.catalog_code
                continue
            name = name_key(i.name)
            seen[name] = seen.get(name, 0) + 1
            keys[i.id] = f"s{s.number}:{name}#{seen[name]}"
    return keys


def curriculum_out(c: Curriculum) -> CurriculumOut:
    names = {i.id: i.name for s in c.semesters for i in s.items}
    keys = item_keys(c)

    def refs(ids: List[int]) -> List[ItemRef]:
        return [ItemRef(id=i, name=names[i]) for i in ids if i in names]

    return CurriculumOut(
        **curriculum_summary(c).model_dump(),
        notes=c.notes,
        semesters=[
            CurriculumSemesterOut(
                number=s.number, credit_limit=s.credit_limit, credits=sum(i.credits for i in s.items),
                items=[
                    CurriculumItemOut(
                        id=i.id, key=keys[i.id], name=i.name, kind=i.kind, credits=i.credits, category=i.category,
                        catalog_code=i.catalog_code, requirement=i.requirement_text,
                        prerequisites=refs(i.prerequisite_ids or []), corequisites=refs(i.corequisite_ids or []),
                    )
                    for i in s.items
                ],
            )
            for s in c.semesters
        ],
    )


def import_report(result: ImportResult) -> CurriculumImportReport:
    c = result.curriculum
    return CurriculumImportReport(
        curriculum=curriculum_summary(c), items=result.items, matched=result.matched,
        unmatched=result.unmatched, ambiguous=result.ambiguous,
        declared_total=c.total_credits, computed_total=computed_credits(c),
    )
