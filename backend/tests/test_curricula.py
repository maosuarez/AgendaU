"""Study plans (openspec add-curricula): format, import rules, endpoints and CLI."""
import copy
import io
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from tests.test_database import TestingSessionLocal, client
from tests.catalog_helpers import isolated_catalog  # noqa: F401  (autouse)

import app.curriculum_import as cli
from app.main import app
from app.auth import get_current_user
from app.models.curriculum import Curriculum, CurriculumItem, CurriculumSemester
from app.models.profile import Profile
from app.models.subject import Subject, SubjectCatalogCode
from app.schemas.curriculum import CurriculumIn

SAMPLE = Path(__file__).resolve().parent / "fixtures" / "sample_curriculum.json"
CREATOR = Profile(id=1, email="c@x.com", role="creator")
VIEWER = Profile(id=2, email="v@x.com", role="viewer")
URL = "/curricula/DEMO-ENG/2025-1"


@pytest.fixture(autouse=True)
def catalog(isolated_catalog):  # noqa: F811  (after its marks, so its cleanup removes these subjects)
    with TestingSessionLocal() as db:
        db.add_all([
            Subject(name="CALCULO DIFERENCIAL", catalog_code="MAT100"),
            Subject(name="DIFFERENTIAL CALCULUS", catalog_code="MAT101"),
            Subject(name="Intro to Programming", catalog_code="PRG100"),
            Subject(name="Integral calculus", catalog_code="MAT200"),
            Subject(
                name="Probability I",
                catalog_code="EST100",
                catalog_code_aliases=[
                    SubjectCatalogCode(catalog_code="EST100"),
                    SubjectCatalogCode(catalog_code="EST900"),
                ],
            ),
        ])
        db.commit()
    app.dependency_overrides[get_current_user] = lambda: CREATOR
    yield
    app.dependency_overrides.pop(get_current_user, None)
    with TestingSessionLocal() as db:
        for model in (CurriculumItem, CurriculumSemester, Curriculum):
            db.query(model).delete()
        db.commit()


def sample(**changes):
    data = json.loads(SAMPLE.read_text(encoding="utf-8"))
    data.update(changes)
    return data


def put(data):
    return client.put(f"/curricula/{data['program_code']}/{data['version']}", json=data)


# ── Format (task 2.1) ──

def test_sample_file_has_no_personal_data():
    data = sample()
    assert set(data) <= {"program_code", "program_name", "version", "effective_from", "total_credits", "notes", "semesters"}
    CurriculumIn.model_validate(data)


def test_unknown_fields_are_rejected():
    data = sample()
    data["semesters"][0]["items"][0]["grade"] = 4.5
    with pytest.raises(ValidationError):
        CurriculumIn.model_validate(data)


@pytest.mark.parametrize("credits", [-1, 61])
def test_out_of_range_credits_are_rejected(credits):
    data = sample()
    data["semesters"][0]["items"][0]["credits"] = credits
    with pytest.raises(ValidationError):
        CurriculumIn.model_validate(data)


def test_unknown_kind_is_rejected():
    data = sample()
    data["semesters"][0]["items"][0]["kind"] = "optional"
    assert put(data).status_code == 422


# ── Import rules (task 2.2) ──

def test_import_stores_semesters_limits_and_items():
    r = put(sample())
    assert r.status_code == 200, r.text
    plan = client.get(URL).json()
    assert [(s["number"], s["credit_limit"], s["credits"]) for s in plan["semesters"]] == [(1, 12, 8), (2, 8, 8), (3, 8, 8)]
    third = plan["semesters"][2]["items"]
    assert [(i["name"], i["kind"], i["credits"]) for i in third] == [
        ("Electiva", "elective", 2), ("Electiva", "elective", 2), ("Emphasis 1", "emphasis", 3), ("Degree Seminar", "subject", 1)]
    assert third[3]["requirement"] == "60% of the plan's credits approved"
    assert plan["semesters"][0]["items"][0]["category"] == "Science"


def test_limit_defaults_to_items_sum():
    put(sample())
    plan = client.get(URL).json()
    assert plan["semesters"][1]["credit_limit"] == 8


def test_items_over_the_limit_reject_naming_the_semester():
    data = sample()
    data["semesters"][2]["credit_limit"] = 6
    r = put(data)
    assert r.status_code == 400
    assert "Semester 3" in r.json()["detail"] and "over its limit of 6" in r.json()["detail"]
    assert client.get(URL).status_code == 404


def test_repeated_semester_number_rejects():
    data = sample()
    data["semesters"][2]["number"] = 2
    r = put(data)
    assert r.status_code == 400 and "Semester 2 appears more than once" in r.json()["detail"]


def test_prerequisites_resolve_ignoring_case_accents_and_spaces():
    put(sample())
    plan = client.get(URL).json()
    sem1 = {i["name"]: i["id"] for i in plan["semesters"][0]["items"]}
    integral, probability, oop = plan["semesters"][1]["items"]
    assert integral["prerequisites"] == [{"id": sem1["Differential Calculus"], "name": "Differential Calculus"}]
    assert probability["corequisites"] == [{"id": integral["id"], "name": "Integral Calculus"}]
    assert oop["prerequisites"][0]["name"] == "Intro to Programming"


def test_accented_reference_matches():
    data = sample()
    data["semesters"][0]["items"][0]["name"] = "Cálculo Diferencial"
    data["semesters"][1]["items"][0]["prerequisites"] = ["calculo diferencial"]
    assert put(data).status_code == 200


def test_unknown_prerequisite_rejects_naming_it():
    data = sample()
    data["semesters"][1]["items"][0]["prerequisites"] = ["Linear Algebra"]
    r = put(data)
    assert r.status_code == 400 and "'Linear Algebra' matches no item" in r.json()["detail"]


def test_ambiguous_reference_rejects():
    data = sample()
    data["semesters"][2]["items"][3]["prerequisites"] = ["Electiva"]
    r = put(data)
    assert r.status_code == 400 and "matches several items" in r.json()["detail"]


def test_prerequisite_in_same_semester_rejects():
    data = sample()
    data["semesters"][1]["items"][2]["prerequisites"] = ["Integral Calculus"]
    r = put(data)
    assert r.status_code == 400 and "earlier semester" in r.json()["detail"]


def test_corequisite_in_later_semester_rejects():
    data = sample()
    data["semesters"][0]["items"][0]["corequisites"] = ["Integral Calculus"]
    r = put(data)
    assert r.status_code == 400 and "same or an earlier semester" in r.json()["detail"]


def test_catalog_matching_by_code_unique_name_and_reports():
    r = put(sample())
    body = r.json()
    plan = client.get(URL).json()
    codes = {i["name"]: i["catalog_code"] for s in plan["semesters"] for i in s["items"]}
    assert codes["Intro to Programming"] == "PRG100"        # by code
    assert codes["Integral Calculus"] == "MAT200"           # by unique folded name
    assert codes["Differential Calculus"] == "MAT101"
    assert codes["Probability I"] == "EST100"
    assert codes["Electiva"] is None and codes["Emphasis 1"] is None  # slots are not matched
    assert body["matched"] == 4
    assert body["ambiguous"] == []
    assert {u["name"] for u in body["unmatched"]} == {"Basic Language Skills", "Object Oriented Programming", "Degree Seminar"}


def test_unknown_catalog_code_is_reported_and_not_stored():
    data = sample()
    data["semesters"][0]["items"][1]["catalog_code"] = "NOPE1"
    body = put(data).json()
    assert {"semester": 1, "name": "Intro to Programming", "catalog_code": "NOPE1"} in body["unmatched"]
    plan = client.get(URL).json()
    assert plan["semesters"][0]["items"][1]["catalog_code"] is None


def test_declared_total_mismatch_is_reported():
    body = put(sample(total_credits=27)).json()
    assert body["declared_total"] == 27 and body["computed_total"] == 24
    assert client.get(URL).status_code == 200


def test_reimport_replaces_and_versions_coexist():
    put(sample())
    put(sample(version="2024-1"))
    data = sample(program_name="Demo Engineering (renamed)")
    data["semesters"] = data["semesters"][:1]
    put(data)
    listed = client.get("/curricula").json()
    assert [(p["version"], p["semester_count"]) for p in listed] == [("2024-1", 3), ("2025-1", 1)]
    assert client.get(URL).json()["program_name"] == "Demo Engineering (renamed)"
    with TestingSessionLocal() as db:
        assert db.query(CurriculumSemester).count() == 4


# ── Endpoints (task 3.1) ──

def test_viewer_cannot_import_or_delete():
    app.dependency_overrides[get_current_user] = lambda: VIEWER
    assert put(sample()).status_code == 403
    assert client.delete(URL).status_code == 403


def test_reading_is_public_and_unknown_is_404():
    put(sample())
    app.dependency_overrides.pop(get_current_user, None)
    assert client.get("/curricula").status_code == 200
    assert client.get(URL).status_code == 200
    assert client.get("/curricula/DEMO-ENG/1999-1").status_code == 404


def test_path_and_body_mismatch_is_400():
    r = client.put("/curricula/DEMO-ENG/2024-1", json=sample())
    assert r.status_code == 400


def test_delete_removes_the_plan():
    put(sample())
    assert client.delete(URL).status_code == 200
    assert client.get(URL).status_code == 404
    assert client.delete(URL).status_code == 404


def test_summary_shape():
    put(sample())
    [summary] = client.get("/curricula").json()
    assert summary["program_code"] == "DEMO-ENG" and summary["version"] == "2025-1"
    assert summary["total_credits"] == 24 and summary["computed_credits"] == 24 and summary["semester_count"] == 3
    assert summary["imported_at"]


# ── CLI (task 3.2) ──

@pytest.fixture
def cli_db(monkeypatch):
    monkeypatch.setattr(cli, "SessionLocal", TestingSessionLocal)


def write(tmp_path, data):
    path = tmp_path / "plan.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    return str(path)


def test_cli_validate_reports_and_saves_nothing(cli_db, tmp_path):
    out = io.StringIO()
    report = cli.run("validate", write(tmp_path, sample(total_credits=27)), out)
    text = out.getvalue()
    assert report.items == 10
    assert "Demo Engineering (DEMO-ENG) plan 2025-1: 3 semesters, 10 items" in text
    assert "24 credits (the document declares 27)" in text
    assert "Not in the catalog: 3" in text and "semester 2: Object Oriented Programming" in text
    assert "Valid (nothing was saved)." in text
    assert client.get(URL).status_code == 404


def test_cli_import_commits(cli_db, tmp_path):
    out = io.StringIO()
    cli.run("import", write(tmp_path, sample()), out)
    assert "Imported." in out.getvalue()
    assert client.get(URL).status_code == 200


def test_cli_errors_exit_1(cli_db, tmp_path, capsys):
    bad = sample()
    bad["semesters"][1]["items"][0]["prerequisites"] = ["Linear Algebra"]
    assert cli.main(["import", write(tmp_path, bad)]) == 1
    assert "'Linear Algebra' matches no item" in capsys.readouterr().err
    invalid = copy.deepcopy(sample())
    invalid["semesters"][0]["items"][0]["credits"] = 99
    assert cli.main(["validate", write(tmp_path, invalid)]) == 1
    assert "semesters.0.items.0.credits" in capsys.readouterr().err
    assert cli.main(["validate", str(tmp_path / "missing.json")]) == 1
    assert client.get(URL).status_code == 404
