"""A user's study plan and passed items (openspec add-profile-curriculum)."""
import json
from pathlib import Path

import pytest

from tests.test_database import TestingSessionLocal, client

from app.main import app
from app.auth import get_current_user
from app.models.curriculum import Curriculum, CurriculumItem, CurriculumSemester
from app.models.profile import Profile
from app.models.profile_curriculum import ProfileCurriculum
from app.models.subject import Subject, SubjectCatalogCode

SAMPLE = Path(__file__).resolve().parent / "fixtures" / "sample_curriculum.json"
PLAN = {"program_code": "DEMO-ENG", "version": "2025-1"}


def sample(**changes):
    data = json.loads(SAMPLE.read_text(encoding="utf-8"))
    data.update(changes)
    return data


@pytest.fixture(autouse=True)
def setup():
    with TestingSessionLocal() as db:
        db.add_all([Subject(name="Intro to Programming", catalog_code="PRG9100")])
        users = [Profile(name=n, email=f"{n}@pc.test", password_hash="x", role="viewer") for n in ("ana", "beto")]
        db.add_all(users)
        db.commit()
        ids = [u.id for u in users]
    state = {"user": ids[0]}
    app.dependency_overrides[get_current_user] = lambda: Profile(id=state["user"], email="u@pc.test", role="creator")
    data = sample()
    data["semesters"][0]["items"][1]["catalog_code"] = "PRG9100"
    assert client.put("/curricula/DEMO-ENG/2025-1", json=data).status_code == 200
    yield state, ids
    app.dependency_overrides.pop(get_current_user, None)
    with TestingSessionLocal() as db:
        db.query(ProfileCurriculum).delete()
        for model in (CurriculumItem, CurriculumSemester, Curriculum):
            db.query(model).delete()
        db.query(Profile).filter(Profile.id.in_(ids)).delete(synchronize_session=False)
        db.query(SubjectCatalogCode).filter(SubjectCatalogCode.catalog_code == "PRG9100").delete()
        db.query(Subject).filter(Subject.catalog_code == "PRG9100").delete()
        db.commit()


def keys():
    plan = client.get("/curricula/DEMO-ENG/2025-1").json()
    return [i["key"] for s in plan["semesters"] for i in s["items"]]


def test_item_keys_are_stable_and_distinct():
    k = keys()
    assert len(k) == len(set(k))
    assert "PRG9100" in k
    assert "s3:electiva#1" in k and "s3:electiva#2" in k
    assert "s1:differential calculus#1" in k


def test_nothing_chosen_returns_null():
    r = client.get("/me/curriculum")
    assert r.status_code == 200 and r.json() is None


def test_choose_plan_and_passed_items_per_user(setup):
    state, ids = setup
    r = client.put("/me/curriculum", json={**PLAN, "passed_keys": ["PRG9100", "s3:electiva#2", "NOT-IN-PLAN", "PRG9100"]})
    assert r.status_code == 200, r.text
    assert r.json()["passed_keys"] == ["PRG9100", "s3:electiva#2"]
    got = client.get("/me/curriculum").json()
    assert got["available"] is True and got["passed_keys"] == ["PRG9100", "s3:electiva#2"]
    state["user"] = ids[1]
    assert client.get("/me/curriculum").json() is None


def test_unknown_plan_is_404_and_changes_nothing():
    client.put("/me/curriculum", json={**PLAN, "passed_keys": []})
    r = client.put("/me/curriculum", json={"program_code": "NOPE", "version": "1", "passed_keys": []})
    assert r.status_code == 404
    assert client.get("/me/curriculum").json()["program_code"] == "DEMO-ENG"


def test_reimport_keeps_marks_and_deleted_plan_is_unavailable():
    client.put("/me/curriculum", json={**PLAN, "passed_keys": ["PRG9100", "s1:differential calculus#1"]})
    data = sample()
    data["semesters"][0]["items"][1]["catalog_code"] = "PRG9100"
    assert client.put("/curricula/DEMO-ENG/2025-1", json=data).status_code == 200
    assert client.get("/me/curriculum").json()["passed_keys"] == ["PRG9100", "s1:differential calculus#1"]
    assert client.delete("/curricula/DEMO-ENG/2025-1").status_code == 200
    got = client.get("/me/curriculum").json()
    assert got["available"] is False and got["program_code"] == "DEMO-ENG"


def test_clear_plan():
    client.put("/me/curriculum", json={**PLAN, "passed_keys": []})
    assert client.delete("/me/curriculum").status_code == 204
    assert client.get("/me/curriculum").json() is None


def test_too_many_keys_is_422():
    r = client.put("/me/curriculum", json={**PLAN, "passed_keys": [f"k{i}" for i in range(401)]})
    assert r.status_code == 422


def test_deleting_the_profile_removes_the_plan(setup):
    _, ids = setup
    client.put("/me/curriculum", json={**PLAN, "passed_keys": ["PRG9100"]})
    with TestingSessionLocal() as db:
        db.delete(db.get(Profile, ids[0]))
        db.commit()
        assert db.query(ProfileCurriculum).filter(ProfileCurriculum.profile_id == ids[0]).count() == 0


def test_requires_authentication():
    app.dependency_overrides.pop(get_current_user, None)
    assert client.get("/me/curriculum").status_code == 401


# ── openspec study-plan-admin-and-passed-subjects ───────────────────────────

@pytest.fixture
def catalog_extra():
    with TestingSessionLocal() as db:
        art = Subject(name="Art History", catalog_code="ART7101")
        db.add(art)
        db.flush()
        db.add(SubjectCatalogCode(subject_id=art.id, catalog_code="ART7101-OLD"))
        db.add(Subject(name="Music", catalog_code="MUS7102"))
        db.commit()
    yield
    with TestingSessionLocal() as db:
        db.query(SubjectCatalogCode).filter(
            SubjectCatalogCode.catalog_code.in_(["ART7101-OLD", "ART7101", "MUS7102"])
        ).delete(synchronize_session=False)
        db.query(Subject).filter(Subject.catalog_code.in_(["ART7101", "MUS7102"])).delete(synchronize_session=False)
        db.commit()


def test_extra_subjects_fill_slots_and_are_cleaned(catalog_extra):
    r = client.put("/me/curriculum", json={**PLAN, "passed_keys": [], "extra_subjects": [
        {"catalog_code": "ART7101-OLD", "slot_key": "s3:electiva#1"},   # alias -> canonical
        {"catalog_code": "MUS7102", "slot_key": "s3:electiva#1"},       # slot already used -> cleared
        {"catalog_code": "ART7101"},                                     # duplicate -> dropped
        {"catalog_code": "NOPE0000"},                                    # unknown -> dropped
        {"catalog_code": "PRG9100"},                                     # a plan item -> dropped
    ]})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["extra_subjects"] == [
        {"catalog_code": "ART7101", "name": "Art History", "slot_key": "s3:electiva#1"},
        {"catalog_code": "MUS7102", "name": "Music", "slot_key": None},
    ]
    assert body["passed_keys"] == ["s3:electiva#1"]
    assert client.get("/me/curriculum").json()["extra_subjects"] == body["extra_subjects"]


def test_slot_must_be_an_elective_or_emphasis_item(catalog_extra):
    r = client.put("/me/curriculum", json={**PLAN, "extra_subjects": [
        {"catalog_code": "MUS7102", "slot_key": "PRG9100"},  # a required subject, not a slot
    ]})
    assert r.status_code == 200, r.text
    assert r.json()["extra_subjects"][0]["slot_key"] is None
    assert r.json()["passed_keys"] == []
