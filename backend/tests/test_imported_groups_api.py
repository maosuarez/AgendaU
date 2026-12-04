"""Imported groups without instructor or time in listings, generator and fit
(openspec add-siga-ingestion, task 3.5; courses spec "Imported group without instructor").
"""
import itertools
import json
from pathlib import Path

import pytest

from tests.test_database import TestingSessionLocal, client
from tests.catalog_helpers import isolated_catalog  # noqa: F401  (autouse)

import app.catalog_publish as cp
from app.auth import get_current_creator, get_current_user
from app.catalog_snapshot import validate
from app.main import app
from app.models.course import Course
from app.models.profile import Profile
from app.models.term import Term

SAMPLE = Path(__file__).resolve().parent / "fixtures" / "sample_snapshot.json"
CREATOR = Profile(id=1, email="c@x.com", role="creator")
_counter = itertools.count(1)


@pytest.fixture
def as_creator():
    app.dependency_overrides[get_current_creator] = lambda: CREATOR
    app.dependency_overrides[get_current_user] = lambda: CREATOR
    yield
    app.dependency_overrides.pop(get_current_creator, None)
    app.dependency_overrides.pop(get_current_user, None)


def published(drop_blocks_of=()):
    """Publish the sample snapshot into a fresh term; returns {code: course id} and the term."""
    data = json.loads(SAMPLE.read_text(encoding="utf-8"))
    n = next(_counter)
    data["term"] = f"{5000 + n}-1"
    for area in data["areas"]:
        area["code"] += f"I{n}"
    for g in data["groups"]:
        g["area"] += f"I{n}"
    data["blocks"] = [b for b in data["blocks"] if b["class_number"] not in drop_blocks_of]
    with TestingSessionLocal() as db:
        cp.apply_plan(db, cp.plan_publication(db, validate(data)), "0" * 64)
        db.commit()
        term = db.query(Term).filter(Term.code == data["term"]).one()
        ids = {c.code: c.id for c in db.query(Course).filter(Course.term_id == term.id)}
        subject_ids = {c.code: c.subject_id for c in db.query(Course).filter(Course.term_id == term.id)}
    return ids, subject_ids, data["term"]


def test_listing_shows_group_without_instructor(as_creator):
    ids, _, term = published()
    res = client.get("/courses", params={"term": term, "q": "fisica"})
    assert res.status_code == 200
    [item] = res.json()["items"]
    assert item["code"] == 1003 and item["teacher_full_name"] is None
    assert all(s["day"] is None and s["instructors"] == [] for s in item["schedules"])

    res = client.get(f"/courses/{ids[1003]}")
    assert res.status_code == 200 and res.json()["teacher_full_name"] is None
    res = client.get("/courses/all", params={"term": term})
    assert res.status_code == 200 and len(res.json()) == 3


def test_listing_handles_group_without_any_block(as_creator):
    ids, _, term = published(drop_blocks_of={1003})
    res = client.get(f"/courses/{ids[1003]}")
    assert res.status_code == 200
    assert res.json()["schedules"] == [] and res.json()["teacher_full_name"] is None


@pytest.mark.parametrize("drop", [(), (1003,)])
def test_generator_accepts_unscheduled_imported_group(as_creator, drop):
    _, _, term = published(drop_blocks_of=set(drop))
    res = client.post("/generate-schedules", json={
        "term": term, "preferencias": {"FISICA MECANICA": {}, "CALCULO DIFERENCIAL": {}},
    })
    assert res.status_code == 200, res.text
    first = res.json()[0]
    codes = {c["code"] for c in first["courses"]}
    assert codes == {1001, 1002, 1003}
    fis = next(c for c in first["courses"] if c["code"] == 1003)
    assert fis["teacher_name"] is None
    # LEC + LAB without stored links: the pairing notice is shown.
    assert any("CALCULO DIFERENCIAL" in n for n in first["notices"])


def test_fit_reports_unscheduled_imported_group_as_pending(as_creator):
    _, subject_ids, term = published()
    res = client.post("/catalog/fit", json={
        "term": term, "subject_ids": [subject_ids[1003]], "include_pending": True,
    })
    assert res.status_code == 200, res.text
    [subject] = res.json()["subjects"]
    assert subject["verdict"] == "pending"
