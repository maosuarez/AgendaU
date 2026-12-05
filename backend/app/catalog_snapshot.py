"""Catalog snapshot: the file format a catalog is published from.

Each installation produces a snapshot of its university's offering however it
likes (an export, a spreadsheet converted to JSON, a script of its own) and
publishes it with ``python -m app.catalog_publish``. The project ships no
scraper for any particular university. A sample lives in
``backend/tests/fixtures/sample_snapshot.json``.

Format, version 1 (JSON)::

    {
      "schema_version": 1,
      "source": "registrar-export",           # free text: where the data came from
      "term": "2027-1", "career": "PREG",
      "extracted_at": "2026-12-04T15:12:56Z",
      "complete": true,                        # every area verified
      "areas":  [{"code": "MATFIS", "name": "Mathematics and Physics",
                  "status": "done", "reported_count": 12,
                  "parsed_count": 12, "error": null}],
      "groups": [{"class_number": 1003, "area": "MATFIS", "catalog_number": "21302",
                  "name": "CALCULO I", "section": "1-LEC", "component": "LEC",
                  "status": "Abierta"}],
      "blocks": [{"class_number": 1003, "position": 1, "day": "Monday",
                  "start_time": "07:00", "end_time": "09:00",
                  "start_date": "2027-01-25", "end_date": "2027-05-29",
                  "location": "AULA 101", "instructors": ["ANA PEREZ"]}],
      "subjects": [{"area": "MATFIS", "catalog_number": "21401", "credits": 3,
                    "description": "Kinematics, dynamics and energy.",
                    "attributes": ["Basic sciences"],
                    "prerequisites": "REQUIRES: CALCULO I",
                    "prerequisite_codes": ["MATFIS21302"]}]
    }

``subjects`` (optional, openspec add-course-metadata) carries descriptive
data per catalog code (area + catalog number); every field is optional. A
field left out keeps the stored value; a field given replaces the catalog
value but never a creator's manual edit. ``name`` on an area (optional) is
its human label. Old snapshots without them remain valid.

Areas are the subject areas the snapshot covers. Status: ``done`` (read; when
``reported_count`` is given it must equal the groups listed), ``empty`` (the
area has no offer), ``failed`` or ``pending`` (refused: the snapshot is
incomplete). Days are English weekdays, times ``HH:MM`` (24 h), dates ISO.
Common placeholders ("Personal", "Staff", "Por Determinar", "TBA") are read
as "none".

``validate`` returns every problem at once. Errors refuse publication;
warnings are reported and the data is stored in a safe form (a block whose
end is not after its start is stored without time).
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, time
from typing import Dict, List, Literal, Optional, Tuple

from pydantic import BaseModel, ConfigDict, ValidationError

SCHEMA_VERSION = 1
WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
TERM_RE = re.compile(r"^\d{4}-\d$")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

# Column limits of the catalog tables.
NAME_MAX = 255
CATALOG_CODE_MAX = 40
SECTION_MAX = 20
COMPONENT_MAX = 10
STATUS_MAX = 20
LOCATION_MAX = 200
INSTRUCTOR_MAX = 200

# Subject details (openspec add-course-metadata).
AREA_NAME_MAX = 100
DESCRIPTION_MAX = 4000
ATTRIBUTE_MAX = 100
ATTRIBUTES_MAX = 30
PREREQUISITES_MAX = 1000
PREREQUISITE_CODES_MAX = 20
CREDITS_MAX = 60

# Text registrars commonly show instead of a value.
PLACEHOLDERS = {"personal", "por determinar", "staff", "tba", "to be announced"}


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SnapshotArea(_Model):
    code: str
    name: Optional[str] = None
    status: Literal["done", "empty", "failed", "pending"]
    reported_count: Optional[int] = None
    parsed_count: Optional[int] = None
    error: Optional[str] = None


class SnapshotGroup(_Model):
    class_number: int
    area: str
    catalog_number: str
    name: str
    section: Optional[str] = None
    component: Optional[str] = None
    status: Optional[str] = None


class SnapshotBlock(_Model):
    class_number: int
    position: int
    day: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    location: Optional[str] = None
    instructors: List[str] = []


class SnapshotSubject(_Model):
    area: str
    catalog_number: str
    credits: Optional[int] = None
    description: Optional[str] = None
    attributes: Optional[List[str]] = None
    prerequisites: Optional[str] = None
    prerequisite_codes: Optional[List[str]] = None


class Snapshot(_Model):
    schema_version: int
    source: str
    term: str
    career: Optional[str] = None
    extracted_at: Optional[str] = None
    complete: bool
    areas: List[SnapshotArea]
    groups: List[SnapshotGroup]
    blocks: List[SnapshotBlock]
    subjects: List[SnapshotSubject] = []


# --- Normalized form used by the publisher ---------------------------------

@dataclass(frozen=True)
class Block:
    position: int
    day: Optional[str]
    start_time: Optional[time]
    end_time: Optional[time]
    start_date: Optional[date]
    end_date: Optional[date]
    location: Optional[str]
    instructors: Tuple[str, ...]


@dataclass(frozen=True)
class Group:
    class_number: int
    catalog_code: str
    name: str
    section: Optional[str]
    component: Optional[str]
    status: Optional[str]
    blocks: Tuple[Block, ...]


@dataclass(frozen=True)
class SubjectDetails:
    """Descriptive data of one catalog code; only ``given`` fields are applied."""
    catalog_code: str
    area_code: str
    area_name: Optional[str]
    credits: Optional[int] = None
    description: Optional[str] = None
    attributes: Optional[Tuple[str, ...]] = None
    prerequisites: Optional[str] = None
    prerequisite_codes: Optional[Tuple[str, ...]] = None
    given: frozenset = frozenset()


@dataclass
class Report:
    errors: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.errors


@dataclass
class Parsed:
    snapshot: Optional[Snapshot]
    groups: List[Group]
    report: Report
    # catalog code -> details; every code of ``groups`` has an entry (area at least).
    details: Dict[str, SubjectDetails] = field(default_factory=dict)


def is_placeholder(text: Optional[str]) -> bool:
    return text is None or text.strip().casefold() in PLACEHOLDERS


def clean_text(text: Optional[str]) -> Optional[str]:
    """Stripped text, or None for blanks and placeholders."""
    if text is None:
        return None
    text = " ".join(text.split())
    return None if not text or is_placeholder(text) else text


def _parse_time(value: Optional[str]) -> Optional[time]:
    if value is None:
        return None
    if not TIME_RE.match(value):
        raise ValueError(f"time '{value}' is not HH:MM")
    hour, minute = value.split(":")
    return time(int(hour), int(minute))


def _parse_date(value: Optional[str]) -> Optional[date]:
    if value is None:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ValueError(f"date '{value}' is not YYYY-MM-DD") from None


def _too_long(label: str, value: Optional[str], limit: int, where: str, report: Report) -> None:
    if value is not None and len(value) > limit:
        report.errors.append(f"{where}: {label} longer than {limit} characters")


def validate(data: object) -> Parsed:
    """Parse and check a snapshot (already decoded from JSON)."""
    report = Report()
    try:
        snapshot = Snapshot.model_validate(data)
    except ValidationError as exc:
        for err in exc.errors()[:20]:
            loc = ".".join(str(p) for p in err["loc"])
            report.errors.append(f"malformed snapshot at {loc}: {err['msg']}")
        return Parsed(None, [], report)

    if snapshot.schema_version != SCHEMA_VERSION:
        report.errors.append(f"unsupported schema_version {snapshot.schema_version} (expected {SCHEMA_VERSION})")
        return Parsed(snapshot, [], report)
    if not TERM_RE.match(snapshot.term):
        report.errors.append(f"malformed term '{snapshot.term}' (expected e.g. 2027-1)")

    # Completeness: every area must be verified.
    unfinished = [a.code for a in snapshot.areas if a.status in ("failed", "pending")]
    if unfinished:
        report.errors.append(f"incomplete snapshot: areas not verified: {', '.join(unfinished)}")
    elif not snapshot.complete:
        report.errors.append("incomplete snapshot: marked incomplete by the extraction")
    if not snapshot.areas:
        report.errors.append("snapshot lists no areas")

    areas = {}
    for area in snapshot.areas:
        if area.code in areas:
            report.errors.append(f"area {area.code} listed twice")
        areas[area.code] = area

    # Groups.
    seen: dict[int, SnapshotGroup] = {}
    per_area: dict[str, int] = {}
    for g in snapshot.groups:
        where = f"group {g.class_number}"
        if g.class_number in seen:
            report.errors.append(f"duplicate class number {g.class_number} in term {snapshot.term}")
            continue
        seen[g.class_number] = g
        if g.class_number <= 0:
            report.errors.append(f"{where}: class number must be positive")
        if g.area not in areas:
            report.errors.append(f"{where}: area {g.area} is not listed in areas")
        per_area[g.area] = per_area.get(g.area, 0) + 1
        if not g.name.strip():
            report.errors.append(f"{where}: blank name")
        if not g.catalog_number.strip() or not g.area.strip():
            report.errors.append(f"{where}: blank area or catalog number")
        _too_long("name", g.name.strip(), NAME_MAX, where, report)
        _too_long("catalog code", g.area.strip() + g.catalog_number.strip(), CATALOG_CODE_MAX, where, report)
        _too_long("section", g.section, SECTION_MAX, where, report)
        _too_long("component", g.component, COMPONENT_MAX, where, report)
        _too_long("status", g.status, STATUS_MAX, where, report)

    # Area counts agree with the groups listed under them.
    for area in snapshot.areas:
        found = per_area.get(area.code, 0)
        if area.status == "done":
            if area.reported_count is not None and area.reported_count != found:
                report.errors.append(
                    f"area {area.code}: source reported {area.reported_count} groups, snapshot has {found}"
                )
        elif area.status == "empty" and found:
            report.errors.append(f"area {area.code}: marked empty but has {found} groups")

    # Blocks.
    blocks_by_group: dict[int, list[Block]] = {}
    positions: set[tuple[int, int]] = set()
    for b in snapshot.blocks:
        where = f"block {b.class_number}/{b.position}"
        if b.class_number not in seen:
            report.errors.append(f"{where}: block without a group")
            continue
        if (b.class_number, b.position) in positions:
            report.errors.append(f"{where}: duplicate block position")
            continue
        positions.add((b.class_number, b.position))
        try:
            start, end = _parse_time(b.start_time), _parse_time(b.end_time)
            start_date, end_date = _parse_date(b.start_date), _parse_date(b.end_date)
        except ValueError as exc:
            report.errors.append(f"{where}: {exc}")
            continue
        day = b.day
        if day is not None and day not in WEEKDAYS:
            report.errors.append(f"{where}: day '{day}' is not an English weekday")
            continue
        if start_date and end_date and end_date < start_date:
            report.errors.append(f"{where}: end date before start date")
            continue
        location = clean_text(b.location)
        _too_long("location", location, LOCATION_MAX, where, report)
        instructors = []
        for name in b.instructors:
            name = clean_text(name)
            if name is None or name in instructors:
                continue
            _too_long("instructor", name, INSTRUCTOR_MAX, where, report)
            instructors.append(name)

        # Unusable timing is stored as "to be determined" and reported.
        if start is not None and end is not None and end <= start:
            report.warnings.append(
                f"{where}: end {b.end_time} not after start {b.start_time}; stored without time"
            )
            day, start, end = None, None, None
        elif (day is None) != (start is None) or (start is None) != (end is None):
            report.warnings.append(f"{where}: day or time missing; stored without time")
            day, start, end = None, None, None

        blocks_by_group.setdefault(b.class_number, []).append(Block(
            position=b.position, day=day, start_time=start, end_time=end,
            start_date=start_date, end_date=end_date, location=location,
            instructors=tuple(instructors),
        ))

    groups: List[Group] = []
    for g in seen.values():
        blocks = tuple(sorted(blocks_by_group.get(g.class_number, []), key=lambda x: x.position))
        if not blocks:
            report.warnings.append(f"group {g.class_number}: no meetings; stored without schedule")
        groups.append(Group(
            class_number=g.class_number,
            catalog_code=g.area.strip() + g.catalog_number.strip(),
            name=" ".join(g.name.split()),
            section=clean_text(g.section),
            component=clean_text(g.component),
            status=clean_text(g.status),
            blocks=blocks,
        ))
    if not groups and not report.errors:
        report.errors.append("snapshot has no groups")
    groups.sort(key=lambda x: x.class_number)
    details = _validate_details(snapshot, seen, areas, report)
    return Parsed(snapshot, groups, report, details)


def _validate_details(snapshot: Snapshot, groups: dict, areas: dict, report: Report) -> Dict[str, SubjectDetails]:
    """Area of every offered code, plus the optional ``subjects`` section."""
    for area in snapshot.areas:
        _too_long("name", clean_text(area.name), AREA_NAME_MAX, f"area {area.code}", report)
    area_of: Dict[str, str] = {}
    for g in groups.values():
        area_of.setdefault(g.area.strip() + g.catalog_number.strip(), g.area.strip())
    details: Dict[str, SubjectDetails] = {}
    for code, area in area_of.items():
        a = areas.get(area)
        details[code] = SubjectDetails(code, area, clean_text(a.name) if a is not None else None)

    seen: set = set()
    for s in snapshot.subjects:
        code = s.area.strip() + s.catalog_number.strip()
        where = f"subject {code}"
        if code in seen:
            report.errors.append(f"{where} listed twice in subjects")
            continue
        seen.add(code)
        if code not in details:
            report.warnings.append(f"{where}: no group in this snapshot; details ignored")
            continue
        given = set()
        values: dict = {}
        fields = s.model_fields_set
        if "credits" in fields:
            given.add("credits")
            if s.credits is not None and not 0 <= s.credits <= CREDITS_MAX:
                report.errors.append(f"{where}: credits must be between 0 and {CREDITS_MAX}")
            values["credits"] = s.credits
        if "description" in fields:
            given.add("description")
            text = s.description.strip() if s.description else None
            _too_long("description", text, DESCRIPTION_MAX, where, report)
            values["description"] = text or None
        if "attributes" in fields:
            given.add("attributes")
            attrs: List[str] = []
            for a in s.attributes or []:
                a = clean_text(a)
                if a is None or a in attrs:
                    continue
                _too_long("attribute", a, ATTRIBUTE_MAX, where, report)
                attrs.append(a)
            if len(attrs) > ATTRIBUTES_MAX:
                report.errors.append(f"{where}: more than {ATTRIBUTES_MAX} attributes")
            values["attributes"] = tuple(attrs)
        if "prerequisites" in fields:
            given.add("prerequisites")
            text = " ".join(s.prerequisites.split()) if s.prerequisites else None
            _too_long("prerequisites", text, PREREQUISITES_MAX, where, report)
            values["prerequisites"] = text or None
        if "prerequisite_codes" in fields:
            given.add("prerequisite_codes")
            codes: List[str] = []
            for c in s.prerequisite_codes or []:
                c = c.strip()
                if not c or c in codes:
                    continue
                _too_long("prerequisite code", c, CATALOG_CODE_MAX, where, report)
                codes.append(c)
            if len(codes) > PREREQUISITE_CODES_MAX:
                report.errors.append(f"{where}: more than {PREREQUISITE_CODES_MAX} prerequisite codes")
            values["prerequisite_codes"] = tuple(codes)
        base = details[code]
        details[code] = SubjectDetails(
            code, base.area_code, base.area_name, given=frozenset(given), **values,
        )
    return details
