"""Program elective lists (openspec add-elective-explorer, task 1.2)."""
import json
from pathlib import Path

import pytest

from tests.test_database import TestingSessionLocal, client
from tests.catalog_helpers import isolated_catalog  # noqa: F401  (autouse)

from app.main import app
from app.auth import get_current_user
from app.models.profile import Profile
from app.models.program import ProgramElective
from app.models.subject import Subject

SAMPLE = Path(__file__).resolve().parent / "fixtures" / "sample_program.json"
CREATOR = Profile(id=1, email="c@x.com", role="creator")
VIEWER = Profile(id=2, email="v@x.com", role="viewer")


@pytest.fixture(autouse=True)
def catalog():
    with TestingSessionLocal() as db:
        for code in ("ING20", "ADM10", "ADM11", "HUM31"):
            if not db.query(Subject).filter(Subject.catalog_code == code).first():
                db.add(Subject(name=f"Subject {code}", catalog_code=code))
        db.commit()
    app.dependency_overrides[get_current_user] = lambda: CREATOR
    yield
    app.dependency_overrides.pop(get_current_user, None)


def sample(**changes):
    data = json.loads(SAMPLE.read_text(encoding="utf-8"))
    data.update(changes)
    return data


def put(data, code=None):
    return client.put(f"/programs/{code or data['code']}", json=data)


def test_sample_file_has_no_personal_data():
    # Only program, categories, credits and catalog codes: nothing about a student.
    data = sample()
    assert set(data) <= {"code", "name", "version", "categories"}
    assert all(set(c) <= {"name", "required_credits", "codes"} for c in data["categories"])


def test_import_reports_unknown_codes_and_imports_the_rest():
    r = put(sample())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["unknown_codes"] == ["XYZ999"]
    assert body["imported"] == 4
    assert [(c["name"], c["required_credits"], c["count"]) for c in body["program"]["categories"]] == [
        ("Professional electives", 6, 3), ("Humanities electives", 2, 1)]
    listed = client.get("/programs").json()
    assert [p["code"] for p in listed] == ["DEMO-PROG"] and listed[0]["version"] == "2026 plan"


def test_import_replaces_the_previous_list():
    put(sample())
    put(sample(categories=[{"name": "Electives", "codes": ["ADM10"]}]))
    with TestingSessionLocal() as db:
        rows = db.query(ProgramElective).all()
        assert [(r.category, r.catalog_code) for r in rows] == [("Electives", "ADM10")]
    assert len(client.get("/programs").json()) == 1


def test_viewer_cannot_import_or_delete():
    app.dependency_overrides[get_current_user] = lambda: VIEWER
    assert put(sample()).status_code == 403
    assert client.delete("/programs/DEMO-PROG").status_code == 403


def test_listing_is_public(monkeypatch):
    put(sample())
    app.dependency_overrides.pop(get_current_user, None)
    monkeypatch.delenv("AUTH_DISABLED", raising=False)
    assert client.get("/programs").status_code == 200


def test_code_mismatch_and_duplicate_categories_are_400():
    assert put(sample(), code="OTHER").status_code == 400
    dup = sample(categories=[{"name": "A", "codes": []}, {"name": "A", "codes": []}])
    assert put(dup).status_code == 400


@pytest.mark.parametrize("change", [{"categories": []}, {"extra": 1}, {"name": ""}])
def test_malformed_file_is_422(change):
    assert put(sample(**change)).status_code == 422


def test_delete():
    put(sample())
    assert client.delete("/programs/DEMO-PROG").status_code == 200
    assert client.get("/programs").json() == []
    assert client.delete("/programs/DEMO-PROG").status_code == 404
