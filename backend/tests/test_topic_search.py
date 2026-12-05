"""Topic search (openspec add-topic-search, tasks 1.1-1.3)."""
import itertools
import time as clock

import pytest

from tests.test_database import TestingSessionLocal, client
from tests.catalog_helpers import isolated_catalog  # noqa: F401  (autouse)

from app import subject_search
from app.models.course import Course
from app.models.subject import Subject, SubjectKeyword
from app.models.term import Term

_terms = itertools.count(1)


@pytest.fixture
def term():
    """A fresh term per test, so other tests' catalog rows never show up."""
    code = f"{2100 + next(_terms)}-1"
    subject_search.invalidate()
    yield code
    subject_search.invalidate()


_codes = itertools.count(50000)


def offer(term_code, name, keywords=(), groups=1, **details):
    with TestingSessionLocal() as db:
        t = db.query(Term).filter(Term.code == term_code).first() or Term(code=term_code)
        s = Subject(name=name, catalog_code=f"T{next(_codes)}", **details)
        s.keywords = [SubjectKeyword(keyword=k, source="manual") for k in keywords]
        for _ in range(groups):
            db.add(Course(code=next(_codes), subject=name, subject_ref=s, term=t, is_active=True))
        db.commit()
        return s.id


def search(term_code, **params):
    r = client.get("/subjects/search", params={"term": term_code, **params})
    assert r.status_code == 200, r.text
    return r.json()


def names(body):
    return [i["name"] for i in body["items"]]


def test_theme_found_only_in_keyword(term):
    offer(term, "Electiva Avanzada", keywords=["machine learning"])
    offer(term, "Historia del Arte")
    body = search(term, q="learning")
    assert names(body) == ["Electiva Avanzada"]
    assert body["items"][0]["reasons"] == ["keyword"]


def test_accents_and_case_are_ignored(term):
    offer(term, "Analítica de Datos")
    assert names(search(term, q="ANALITICA")) == ["Analítica de Datos"]
    assert names(search(term, q="analít")) == ["Analítica de Datos"]  # 4+ letters: prefix


def test_every_word_must_match_and_stop_words_are_ignored(term):
    offer(term, "Gestión Ambiental", description="Políticas de medio ambiente")
    offer(term, "Gestión de Proyectos")
    assert names(search(term, q="gestion de ambiental")) == ["Gestión Ambiental"]
    assert names(search(term, q="gestion medio")) == ["Gestión Ambiental"]
    assert search(term, q="gestion astronomia")["total"] == 0


def test_short_words_match_whole_words_only(term):
    offer(term, "Big Data")
    offer(term, "Databases Lab")
    assert names(search(term, q="dat")) == []  # 3 letters: no prefix match
    assert names(search(term, q="data")) == ["Big Data", "Databases Lab"]


def test_name_ranks_above_keyword_above_area_and_description(term):
    offer(term, "Zeta Description", description="Curso sobre negociacion empresarial")
    offer(term, "Yota Area", area_code="NEG", area_name="Negociación")
    offer(term, "Xi Keyword", keywords=["negociación internacional"])
    offer(term, "Negociación Básica")
    body = search(term, q="negociacion")
    assert names(body) == ["Negociación Básica", "Xi Keyword", "Yota Area", "Zeta Description"]
    assert [i["reasons"][0] for i in body["items"]] == ["name", "keyword", "area", "description"]


def test_filters_exclude_unknown_data(term):
    offer(term, "Dos Créditos", credits=2, attributes=["Electiva"], area_code="ADM", career="PREG")
    offer(term, "Sin Créditos", attributes=["Electiva"], area_code="ADM")
    offer(term, "Tres Créditos", credits=3, area_code="ING")
    assert names(search(term, credits=2)) == ["Dos Créditos"]
    assert names(search(term, attribute="electiva")) == ["Dos Créditos", "Sin Créditos"]
    assert names(search(term, area="ADM", career="PREG")) == ["Dos Créditos"]
    facets = search(term)["facets"]
    assert facets == {"attributes": [{"name": "Electiva", "count": 2}], "credits": [2, 3]}


def test_only_offered_subjects_of_the_term_are_searched(term):
    offer(term, "Ofrecida Química")
    with TestingSessionLocal() as db:
        db.add(Subject(name="No Ofrecida Química", catalog_code=f"T{next(_codes)}"))
        db.commit()
    assert names(search(term, q="quimica")) == ["Ofrecida Química"]


def test_pagination_contract(term):
    for i in range(5):
        offer(term, f"Seminario {i}", groups=2)
    body = search(term, q="seminario", page=2, page_size=2)
    assert (body["term"], body["total"], body["page"], body["page_size"]) == (term, 5, 2, 2)
    assert names(body) == ["Seminario 2", "Seminario 3"]
    item = body["items"][0]
    assert item["group_count"] == 2 and item["score"] == 8 and item["credits"] is None


def test_areas_list_counts(term):
    offer(term, "A1", area_code="ADM", area_name="Administración")
    offer(term, "A2", area_code="ADM")
    offer(term, "B1", area_code="BIO", area_name="Biología")
    offer(term, "Sin área")
    r = client.get("/areas", params={"term": term})
    assert r.status_code == 200
    assert r.json() == {"term": term, "areas": [
        {"code": "ADM", "name": "Administración", "count": 2},
        {"code": "BIO", "name": "Biología", "count": 1},
    ]}


def test_search_is_public(term, monkeypatch):
    monkeypatch.delenv("AUTH_DISABLED", raising=False)
    offer(term, "Pública")
    assert client.get("/subjects/search", params={"term": term}).status_code == 200
    assert client.get("/areas", params={"term": term}).status_code == 200


@pytest.mark.parametrize("params", [
    {"q": "x" * 500}, {"q": "x" * 101}, {"page_size": 101}, {"page": 0}, {"credits": 61},
])
def test_bounds_are_422(term, params):
    assert client.get("/subjects/search", params={"term": term, **params}).status_code == 422


def test_unknown_term_is_404():
    assert client.get("/subjects/search", params={"term": "1999-9"}).status_code == 404


def test_curation_invalidates_the_index(term):
    sid = offer(term, "Robótica")
    assert search(term, q="drones")["total"] == 0
    from app.main import app
    from app.auth import get_current_user
    from app.models.profile import Profile
    app.dependency_overrides[get_current_user] = lambda: Profile(id=1, email="c@x.com", role="creator")
    try:
        assert client.put(f"/subjects/{sid}/curation", json={"keywords": ["drones"]}).status_code == 200
    finally:
        app.dependency_overrides.pop(get_current_user, None)
    assert names(search(term, q="drones")) == ["Robótica"]


# --- Latency (1.3) ----------------------------------------------------------

def test_warm_search_of_a_large_term_is_under_300ms(term):
    """1,500 subjects with full metadata; warm requests must stay under 300 ms."""
    words = ["datos", "gestión", "ambiental", "finanzas", "diseño", "salud", "derecho", "energía",
             "lenguaje", "historia", "química", "redes", "ética", "mercados", "música"]
    with TestingSessionLocal() as db:
        t = Term(code=term)
        for i in range(1500):
            w1, w2 = words[i % 15], words[(i * 7) % 15]
            s = Subject(
                name=f"{w1.title()} {w2} {i}", catalog_code=f"P{i}X{term}", area_code=f"A{i % 40}",
                area_name=f"Área {w1}", credits=1 + i % 4, attributes=[f"Atributo {w2}", "Electiva"],
                description=f"Curso de {w1} y {w2} con proyectos aplicados en {words[(i * 3) % 15]}. " * 3,
            )
            s.keywords = [SubjectKeyword(keyword=f"{w2} aplicada", source="manual")]
            db.add(Course(code=900000 + i, subject=s.name, subject_ref=s, term=t, is_active=True))
        db.commit()
    search(term, q="datos")  # build the index
    timings = []
    for q in ("datos", "gestion ambiental", "energia aplicada", "music", "derecho redes mercados"):
        start = clock.perf_counter()
        search(term, q=q, page_size=100)
        timings.append(clock.perf_counter() - start)
    print(f"warm search timings (ms): {[round(t * 1000, 1) for t in timings]}")
    assert max(timings) < 0.3, timings


# --- Combined with "only what fits" (2.2) -----------------------------------

def test_fit_with_search_ranks_then_filters_then_paginates(term):
    from datetime import time
    from app.main import app
    from app.auth import get_current_user
    from app.models.course_schedule import CourseSchedule
    from app.models.profile import Profile
    from app.routers import fit as fit_router

    # 6 "datos" subjects: the even ones meet Monday 7-9 (blocked), the odd ones Tuesday.
    with TestingSessionLocal() as db:
        t = Term(code=term)
        for i in range(6):
            s = Subject(name=f"Datos {i}", catalog_code=f"F{i}{term}")
            c = Course(code=700000 + i, subject=s.name, subject_ref=s, term=t, is_active=True, component="LEC")
            c.schedules.append(CourseSchedule(day="Monday" if i % 2 == 0 else "Tuesday",
                                              start_time=time(7), end_time=time(9)))
            db.add(c)
        db.add(Course(code=700099, subject="Historia", subject_ref=Subject(name="Historia"), term=t, is_active=True))
        db.commit()
    fit_router.clear_cache()
    app.dependency_overrides[get_current_user] = lambda: Profile(id=1, email="v@x.com", role="viewer")
    try:
        body = {"term": term, "freetime": {"monday": [7, 8]}, "search": {"q": "datos"},
                "only_fitting": True, "page_size": 2}
        first = client.post("/catalog/fit", json=body).json()
        second = client.post("/catalog/fit", json={**body, "page": 2}).json()
    finally:
        app.dependency_overrides.pop(get_current_user, None)
    assert first["total"] == 3
    # Pages are full: filtering happens before paginating.
    assert [s["subject"] for s in first["subjects"]] == ["Datos 1", "Datos 3"]
    assert [s["subject"] for s in second["subjects"]] == ["Datos 5"]
    assert first["subjects"][0]["reasons"] == ["name"] and first["subjects"][0]["verdict"] == "fits"
