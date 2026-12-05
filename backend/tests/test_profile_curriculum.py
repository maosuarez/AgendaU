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
