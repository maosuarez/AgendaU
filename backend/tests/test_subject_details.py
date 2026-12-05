"""Subject detail and curation (openspec add-course-metadata, tasks 2.3 and 3.1)."""
import pytest

from tests.test_database import TestingSessionLocal, client
from tests.catalog_helpers import isolated_catalog  # noqa: F401  (autouse)

from app.main import app
from app.auth import get_current_creator, get_current_user
from app.models.profile import Profile
from app.models.subject import Subject, SubjectKeyword
from app.subject_details import prerequisite_parts

CREATOR = Profile(id=1, email="c@x.com", role="creator")
VIEWER = Profile(id=2, email="v@x.com", role="viewer")


@pytest.fixture(autouse=True)
def no_overrides():
    yield
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides.pop(get_current_creator, None)


def as_user(profile):
    app.dependency_overrides[get_current_user] = lambda: profile


def add(**kw):
    with TestingSessionLocal() as db:
        s = Subject(**kw)
        db.add(s)
        db.commit()
        return s.id


# --- Prerequisite linking (2.3) ---------------------------------------------

def test_prerequisite_parts_drop_label_and_split():
    assert prerequisite_parts("REQUIERE: FISICA MECANICA Y CALCULO I") == ["FISICA MECANICA", "CALCULO I"]
    assert prerequisite_parts("Álgebra lineal, Cálculo II or Physics") == ["Álgebra lineal", "Cálculo II", "Physics"]


def test_unknown_subject_shows_only_offering_data():
    sid = add(name="Ética general")
    body = client.get(f"/subjects/{sid}").json()
    assert body["name"] == "Ética general"
    assert body["credits"] is None and body["description"] is None and body["area"] is None
    assert body["attributes"] == [] and body["keywords"] == [] and body["prerequisites"] is None


def test_codes_link_directly():
    target = add(name="Cálculo Diferencial ZQ", catalog_code="ZQ100")
    sid = add(name="Física ZQ", catalog_code="ZQ200", prerequisites="Ver plan", prerequisite_codes=["ZQ100", "ZQMISSING"])
    links = client.get(f"/subjects/{sid}").json()["prerequisites"]["links"]
    assert [link["subject_id"] for link in links] == [target]


def test_unique_name_match_links_ignoring_accents():
    target = add(name="Mecánica Clásica Unica XK")
    sid = add(name="Ondas XK", prerequisites="REQUIRES: MECANICA CLASICA UNICA XK")
    body = client.get(f"/subjects/{sid}").json()
    assert body["prerequisites"]["text"] == "REQUIRES: MECANICA CLASICA UNICA XK"
    assert [link["subject_id"] for link in body["prerequisites"]["links"]] == [target]


def test_merged_subject_with_multiple_codes_links_cleanly():
    from app.models.subject import SubjectCatalogCode
    with TestingSessionLocal() as db:
        s = Subject(name="Seminario Unico XJ", catalog_code="XJ1")
        s.catalog_code_aliases.append(SubjectCatalogCode(catalog_code="XJ1"))
        s.catalog_code_aliases.append(SubjectCatalogCode(catalog_code="XJ2"))
        db.add(s)
        db.commit()
        target_id = s.id
    sid = add(name="Tesis XJ", prerequisites="Seminario unico XJ")
    body = client.get(f"/subjects/{sid}").json()
    assert [link["subject_id"] for link in body["prerequisites"]["links"]] == [target_id]


def test_missing_subject_is_404():
    assert client.get("/subjects/999999").status_code == 404


# --- Curation (3.1) ---------------------------------------------------------

def test_viewer_cannot_curate():
    sid = add(name="Redes XV")
    as_user(VIEWER)
    r = client.put(f"/subjects/{sid}/curation", json={"keywords": ["networks"]})
    assert r.status_code == 403


def test_curation_requires_authentication(monkeypatch):
    monkeypatch.delenv("AUTH_DISABLED", raising=False)
    sid = add(name="Redes XW")
    assert client.put(f"/subjects/{sid}/curation", json={"keywords": ["x"]}).status_code == 401


@pytest.mark.parametrize("body", [
    {"keywords": [f"k{i}" for i in range(31)]},
    {"keywords": ["x" * 51]},
    {"keywords": ["  "]},
    {"description": "x" * 4001},
])
def test_oversized_curation_is_422(body):
    sid = add(name="Redes XY")
    as_user(CREATOR)
    assert client.put(f"/subjects/{sid}/curation", json=body).status_code == 422


def test_creator_curates_description_and_keywords_with_sources():
    sid = add(name="Analítica XU", description="Catalog text", description_source="catalog")
    with TestingSessionLocal() as db:
        db.add(SubjectKeyword(subject_id=sid, keyword="datos", source="suggested"))
        db.commit()
    as_user(CREATOR)
    r = client.put(f"/subjects/{sid}/curation", json={
        "description": "  Curated text ", "keywords": ["Datos", "machine learning", "datos", "MACHINE LEARNING"],
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["description"] == "Curated text" and body["description_source"] == "manual"
    assert body["keywords"] == [
        {"keyword": "Datos", "source": "suggested"},  # kept keyword keeps its source
        {"keyword": "machine learning", "source": "manual"},
    ]
    # Only the fields sent change.
    r = client.put(f"/subjects/{sid}/curation", json={"keywords": []})
    assert r.json()["keywords"] == [] and r.json()["description"] == "Curated text"
    # Blank description removes the manual one.
    r = client.put(f"/subjects/{sid}/curation", json={"description": ""})
    assert r.json()["description"] is None and r.json()["description_source"] is None


# --- Suggestion import (openspec add-topic-search, task 3.1) ----------------

def suggest(body):
    return client.post("/subjects/suggestions", json=body)


def test_viewer_cannot_import_suggestions():
    as_user(VIEWER)
    assert suggest({"schema_version": 1, "suggestions": []}).status_code == 403


@pytest.mark.parametrize("body", [
    {"schema_version": 2, "suggestions": []},
    {"schema_version": 1, "suggestions": [{"catalog_code": "X", "keywords": ["k"] * 31}]},
    {"schema_version": 1, "suggestions": [{"catalog_code": "X", "extra": 1}]},
])
def test_malformed_suggestion_file_is_422(body):
    as_user(CREATOR)
    assert suggest(body).status_code == 422


def test_suggestions_are_marked_and_never_override_manual_values():
    manual = add(name="Finanzas SG", catalog_code="SG1", description="Mine", description_source="manual")
    empty = add(name="Mercados SG", catalog_code="SG2")
    with TestingSessionLocal() as db:
        db.add(SubjectKeyword(subject_id=manual, keyword="Inversión", source="manual"))
        db.commit()
    as_user(CREATOR)
    r = suggest({"schema_version": 1, "suggestions": [
        {"catalog_code": "SG1", "keywords": ["inversion", "riesgo"], "description": "Suggested"},
        {"catalog_code": "SG2", "keywords": ["bolsa"], "description": "Mercados de capitales."},
        {"catalog_code": "NOPE", "keywords": ["x"]},
    ]})
    assert r.status_code == 200, r.text
    assert r.json() == {"subjects_updated": 2, "keywords_added": 2, "descriptions_set": 1,
                        "keywords_over_limit": 0, "unknown_codes": ["NOPE"]}
    a = client.get(f"/subjects/{manual}").json()
    assert a["description"] == "Mine" and a["description_source"] == "manual"
    assert a["keywords"] == [{"keyword": "Inversión", "source": "manual"}, {"keyword": "riesgo", "source": "suggested"}]
    b = client.get(f"/subjects/{empty}").json()
    assert b["description_source"] == "suggested" and b["keywords"] == [{"keyword": "bolsa", "source": "suggested"}]
    # Importing the same file again adds nothing.
    again = suggest({"schema_version": 1, "suggestions": [
        {"catalog_code": "SG1", "keywords": ["riesgo"]}, {"catalog_code": "SG2", "description": "Other"}]}).json()
    assert again["subjects_updated"] == 0 and again["descriptions_set"] == 0
