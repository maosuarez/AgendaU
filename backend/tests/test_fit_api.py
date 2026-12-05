# tests/test_fit_api.py
"""POST /catalog/fit (add-fit-filter): contract, auth, bounds and agreement with the generator."""
import pytest

from tests.test_database import TestingSessionLocal, client
from tests.fixtures.scheduling import EDGE_CASES, WEEKLY_IN_RANGE
from tests.scheduling_helpers import load_groups, wipe_catalog

from app.main import app
from app.auth import get_current_user
from app.models.course import Course
from app.models.profile import Profile
from app.models.subject import Subject
from app.routers import fit as fit_router


@pytest.fixture(autouse=True)
def catalog():
    app.dependency_overrides[get_current_user] = lambda: Profile(id=1, email="v@x.com", role="viewer")
    fit_router.clear_cache()
    with TestingSessionLocal() as db:
        wipe_catalog(db)
        load_groups(db, WEEKLY_IN_RANGE + EDGE_CASES)
    yield
    with TestingSessionLocal() as db:
        wipe_catalog(db)
    fit_router.clear_cache()
    app.dependency_overrides.pop(get_current_user, None)


def fit(**body):
    return client.post("/catalog/fit", json=body)


def subject_id(name):
    with TestingSessionLocal() as db:
        return db.query(Course.subject_id).filter(Course.subject == name).first()[0]


def by_name(response):
    return {s["subject"]: s for s in response.json()["subjects"]}


def test_requires_authentication(monkeypatch):
    app.dependency_overrides.pop(get_current_user, None)
    monkeypatch.delenv("AUTH_DISABLED", raising=False)
    assert fit().status_code == 401


def test_listing_contract_and_verdicts():
    r = fit(selected_codes=[1001], page_size=100)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["term"] and data["total"] == len(data["subjects"]) == 10
    subjects = by_name(r)
    fisica = {g["code"]: g for g in subjects["Física"]["groups"]}
    assert fisica[2001]["verdict"] == "conflicts"
    clash = fisica[2001]["clashes"][0]
    assert clash == {
        "reason": "selected", "day": "Monday", "start_time": "08:00", "end_time": "10:00",
        "code": 1001, "subject": "Cálculo", "component": "LEC",
        "with_day": "Monday", "with_start_time": "07:00", "with_end_time": "09:00",
    }
    assert fisica[2002]["verdict"] == "fits"
    assert subjects["Física"]["verdict"] == "fits"
    assert subjects["Proyecto"]["verdict"] == "pending"
    assert subjects["Cálculo"]["selected"] is True
    assert {g["code"]: g["selected"] for g in subjects["Cálculo"]["groups"]}[1001] is True
    assert data["selection"] == [{
        "code": 1001, "found": True, "subject": "Cálculo", "subject_id": subjects["Cálculo"]["subject_id"],
        "catalog_code": None, "component": "LEC", "section": "1-LEC", "verdict": "fits", "clashes": [],
    }]


def test_blocked_time_clash():
    r = fit(freetime={"monday": [8]}, subject_ids=[subject_id("Física")])
    g = {g["code"]: g for g in r.json()["subjects"][0]["groups"]}[2001]
    assert g["verdict"] == "conflicts"
    assert g["clashes"][0]["reason"] == "blocked" and g["clashes"][0]["code"] is None


def test_subject_needs_every_component():
    # Labs: 7101 Mon 11-13, 7102 Fri 07-09.
    r = fit(freetime={"monday": [12], "friday": [8]}, subject_ids=[subject_id("Biología")])
    s = r.json()["subjects"][0]
    assert s["verdict"] == "conflicts"
    assert any(g["verdict"] == "fits" for g in s["groups"] if g["component"] == "LEC")


def test_only_fitting_filters_before_paginating():
    # Blocking all of Monday morning removes Estadística 4001 and several Monday groups.
    body = dict(freetime={"monday": list(range(7, 13))}, only_fitting=True, page_size=3)
    first = fit(**body, page=1).json()
    second = fit(**body, page=2).json()
    everything = fit(freetime=body["freetime"], page_size=100).json()
    fitting = [s["subject"] for s in everything["subjects"] if s["verdict"] == "fits"]
    assert first["total"] == len(fitting)
    assert [s["subject"] for s in first["subjects"] + second["subjects"]] == fitting[:6]
    assert len(first["subjects"]) == 3
    for s in first["subjects"]:
        assert all(g["verdict"] == "fits" for g in s["groups"])


def test_pending_only_when_included():
    names = [s["subject"] for s in fit(only_fitting=True, page_size=100).json()["subjects"]]
    assert "Proyecto" not in names
    names = [s["subject"] for s in fit(only_fitting=True, include_pending=True, page_size=100).json()["subjects"]]
    assert "Proyecto" in names


def test_query_filters_like_the_listing():
    assert [s["subject"] for s in fit(q="calculo").json()["subjects"]] == ["Cálculo"]
    assert [s["subject"] for s in fit(q="7101").json()["subjects"]] == ["Biología"]


def test_withdrawn_selected_code_and_selection_clash():
    r = fit(selected_codes=[1001, 2001, 9999])
    sel = {s["code"]: s for s in r.json()["selection"]}
    assert sel[9999] == {**sel[9999], "found": False, "verdict": None}
    assert sel[1001]["verdict"] == "conflicts" and sel[1001]["clashes"][0]["code"] == 2001


def test_inactive_groups_are_ignored_and_cache_refreshes():
    sid = subject_id("Química")
    assert {g["code"] for g in fit(subject_ids=[sid]).json()["subjects"][0]["groups"]} == {3001, 3002, 3003}
    with TestingSessionLocal() as db:
        db.query(Course).filter(Course.code == 3003).update({Course.is_active: False}, synchronize_session=False)
        db.commit()
    assert {g["code"] for g in fit(subject_ids=[sid]).json()["subjects"][0]["groups"]} == {3001, 3002}


def test_fit_agrees_with_generator():
    """A subject 'fits' around a selection exactly when the generator, given the
    selected groups as fixed codes, can add that subject."""
    selection = {"Cálculo": 1002, "Química": 3001}
    r = fit(selected_codes=list(selection.values()), page_size=100).json()
    for s in r["subjects"]:
        if s["subject"] in selection or s["verdict"] == "pending":
            continue
        prefs = {name: {"codes": [code]} for name, code in selection.items()}
        prefs[s["subject"]] = {}
        gen = client.post("/generate-schedules?count=1", json={"preferencias": prefs})
        assert (s["verdict"] == "fits") == (gen.status_code == 200), (s["subject"], gen.text)


@pytest.mark.parametrize("body", [
    {"selected_codes": list(range(1000, 1021))},
    {"courses": [{"subject": f"S{i}"} for i in range(13)]},
    {"subject_ids": list(range(1, 52))},
    {"page_size": 101},
    {"q": "x" * 101},
    {"freetime": {"lunes": [7]}},
])
def test_bounds_are_422(body):
    assert fit(**body).status_code == 422


def test_limits_accepted():
    assert fit(selected_codes=list(range(1000, 1020)), subject_ids=list(range(1, 51))).status_code == 200


def test_generator_courses_multi_option_fit():
    # Física has 2001 (Mon 08-10) and 2002 (Tue 08-10).
    # Cálculo 1001 is Mon 07-09 (clashes with Física 2001, fits Física 2002).
    # Passing Cálculo 1001 as a flexible Generator course means Física 2002 fits and 2001 conflicts.
    # Passing Cálculo without code restrictions (1001 Mon 07-09 OR 1002 Wed 07-09) means BOTH Física 2001 and 2002 fit!
    r_one = fit(courses=[{"subject": "Cálculo", "codes": [1001]}], page_size=100)
    assert r_one.status_code == 200
    fis_one = {g["code"]: g["verdict"] for g in by_name(r_one)["Física"]["groups"]}
    assert fis_one[2001] == "conflicts" and fis_one[2002] == "fits"

    r_flex = fit(courses=[{"subject": "Cálculo"}], page_size=100)
    assert r_flex.status_code == 200
    fis_flex = {g["code"]: g["verdict"] for g in by_name(r_flex)["Física"]["groups"]}
    assert fis_flex[2001] == "fits" and fis_flex[2002] == "fits"
