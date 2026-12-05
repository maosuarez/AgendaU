"""Snapshot validation (openspec add-siga-ingestion, task 3.1): one test per rejection."""
import copy
import json
from datetime import time
from pathlib import Path

import pytest

import tests.test_database  # noqa: F401  (sets ENV=test before app imports)

from app.catalog_snapshot import validate

SAMPLE = Path(__file__).resolve().parent / "fixtures" / "sample_snapshot.json"


@pytest.fixture
def snap():
    return json.loads(SAMPLE.read_text(encoding="utf-8"))


def errors(data):
    return validate(data).report.errors


def test_sample_snapshot_is_valid_and_normalized(snap):
    parsed = validate(snap)
    assert parsed.report.errors == []
    assert [g.class_number for g in parsed.groups] == [1001, 1002, 1003]
    calc = parsed.groups[0]
    assert calc.catalog_code == "MATFISEI21302"
    assert calc.blocks[0].day == "Monday" and calc.blocks[0].start_time == time(7, 0)
    assert calc.blocks[0].instructors == ("ANA MARIA PEREZ GOMEZ", "LUIS CARLOS ROJAS")
    fis = parsed.groups[2]
    # Placeholders become "none"; the zero-length block is kept without time.
    assert fis.blocks[0].location is None and fis.blocks[0].instructors == ()
    assert fis.blocks[1].day is None and fis.blocks[1].start_time is None
    assert fis.blocks[1].location == "AULA 205"
    assert any("not after start" in w for w in parsed.report.warnings)


def test_rejects_failed_area_and_names_it(snap):
    snap["areas"][1]["status"] = "failed"
    assert any("incomplete" in e and "HISTOR" in e for e in errors(snap))


def test_rejects_snapshot_marked_incomplete(snap):
    snap["complete"] = False
    assert any("incomplete" in e for e in errors(snap))


def test_rejects_duplicate_class_number(snap):
    snap["groups"].append(copy.deepcopy(snap["groups"][0]))
    snap["areas"][0]["reported_count"] = 4
    assert any("duplicate class number 1001" in e for e in errors(snap))


def test_rejects_block_without_group(snap):
    snap["blocks"].append({**snap["blocks"][0], "class_number": 9999})
    assert any("block without a group" in e for e in errors(snap))


def test_rejects_count_mismatch(snap):
    snap["areas"][0]["reported_count"] = 4
    assert any("source reported 4" in e for e in errors(snap))


def test_count_is_optional(snap):
    snap["areas"][0]["reported_count"] = None
    assert errors(snap) == []


def test_rejects_empty_area_with_groups(snap):
    snap["groups"][2]["area"] = "HISTOR"
    snap["areas"][0]["reported_count"] = 2
    assert any("marked empty" in e for e in errors(snap))


def test_rejects_group_of_unlisted_area(snap):
    snap["groups"][2]["area"] = "QUIMIC"
    snap["areas"][0]["reported_count"] = 2
    assert any("not listed" in e for e in errors(snap))


@pytest.mark.parametrize("field,value,needle", [
    ("day", "Lunes", "not an English weekday"),
    ("start_time", "7:00AM", "not HH:MM"),
    ("start_date", "01/25/2027", "not YYYY-MM-DD"),
    ("end_date", "2027-01-01", "end date before start date"),
])
def test_rejects_malformed_block_values(snap, field, value, needle):
    snap["blocks"][0][field] = value
    assert any(needle in e for e in errors(snap))


def test_rejects_duplicate_block_position(snap):
    snap["blocks"].append(copy.deepcopy(snap["blocks"][0]))
    assert any("duplicate block position" in e for e in errors(snap))


def test_rejects_too_long_values(snap):
    snap["groups"][0]["name"] = "X" * 256
    assert any("name longer than 255" in e for e in errors(snap))


def test_rejects_blank_name(snap):
    snap["groups"][0]["name"] = "  "
    assert any("blank name" in e for e in errors(snap))


def test_rejects_unknown_schema_version(snap):
    snap["schema_version"] = 2
    assert any("unsupported schema_version" in e for e in errors(snap))


def test_rejects_wrong_structure(snap):
    del snap["groups"][0]["class_number"]
    assert any("malformed snapshot" in e for e in errors(snap))


def test_rejects_malformed_term(snap):
    snap["term"] = "2027"
    assert any("malformed term" in e for e in errors(snap))


def test_day_without_time_is_stored_unscheduled(snap):
    snap["blocks"][0]["start_time"] = None
    snap["blocks"][0]["end_time"] = None
    parsed = validate(snap)
    assert parsed.report.ok
    assert parsed.groups[0].blocks[0].day is None
    assert any("day or time missing" in w for w in parsed.report.warnings)


def test_group_without_blocks_is_accepted_with_warning(snap):
    snap["blocks"] = [b for b in snap["blocks"] if b["class_number"] != 1002]
    parsed = validate(snap)
    assert parsed.report.ok
    assert any("group 1002: no meetings" in w for w in parsed.report.warnings)


# --- Subject details (openspec add-course-metadata, task 1.1) ---------------

def test_sample_details_are_parsed(snap):
    parsed = validate(snap)
    fis = parsed.details["MATFISEI21401"]
    assert fis.area_code == "MATFIS" and fis.area_name == "Mathematics and Physics"
    assert fis.credits == 3 and fis.attributes == ("Basic sciences", "Laboratory")
    assert fis.prerequisites == "REQUIRES: CALCULO DIFERENCIAL"
    assert fis.prerequisite_codes == ("MATFISEI21302",)
    assert fis.given == {"credits", "description", "attributes", "prerequisites", "prerequisite_codes"}
    calc = parsed.details["MATFISEI21302"]
    assert "prerequisites" not in calc.given  # omitted: the stored value stays


def test_snapshot_without_details_still_validates(snap):
    del snap["subjects"]
    del snap["areas"][0]["name"]
    parsed = validate(snap)
    assert parsed.report.errors == []
    # Every offered code still gets its area, with nothing else given.
    assert parsed.details["MATFISEI21302"].area_code == "MATFIS"
    assert parsed.details["MATFISEI21302"].given == frozenset()


@pytest.mark.parametrize("field,value,needle", [
    ("credits", 61, "credits must be between"),
    ("credits", -1, "credits must be between"),
    ("description", "x" * 4001, "description longer than"),
    ("attributes", [f"a{i}" for i in range(31)], "more than 30 attributes"),
    ("prerequisites", "x" * 1001, "prerequisites longer than"),
])
def test_rejects_out_of_range_details_and_names_subject(snap, field, value, needle):
    snap["subjects"][0][field] = value
    errs = errors(snap)
    assert any(needle in e and "MATFISEI21302" in e for e in errs), errs


def test_details_for_unoffered_code_are_ignored_with_warning(snap):
    snap["subjects"].append({"area": "MATFIS", "catalog_number": "X999", "credits": 2})
    parsed = validate(snap)
    assert parsed.report.errors == []
    assert "MATFISX999" not in parsed.details
    assert any("MATFISX999" in w for w in parsed.report.warnings)


def test_duplicate_subject_entry_is_rejected(snap):
    snap["subjects"].append(dict(snap["subjects"][0]))
    assert any("listed twice in subjects" in e for e in errors(snap))
