# tests/test_scheduling_api.py
"""POST /generate-schedules on real-offering shapes (generalize-conflict-engine)."""
import pytest

from tests.test_database import TestingSessionLocal, client
from tests.fixtures.scheduling import EDGE_CASES
from tests.scheduling_helpers import load_groups, wipe_catalog

from app.main import app
from app.auth import get_current_user
from app.models.course import Course
from app.models.profile import Profile
from app.models.subject import Subject


@pytest.fixture(autouse=True)
def edge_catalog():
    app.dependency_overrides[get_current_user] = lambda: Profile(id=1, email="v@x.com", role="viewer")
    with TestingSessionLocal() as db:
        wipe_catalog(db)
        load_groups(db, EDGE_CASES)
    yield
    with TestingSessionLocal() as db:
        wipe_catalog(db)
    app.dependency_overrides.pop(get_current_user, None)


def gen(prefs, freetime=None, count=50):
    return client.post(f"/generate-schedules?count={count}", json={"preferencias": prefs, "freetime": freetime or {}})


def combos(response):
    return sorted(tuple(sorted(c["code"] for c in s["courses"])) for s in response.json())


def test_lecture_and_laboratory_one_of_each():
    r = gen({"Biología": {}})
    assert r.status_code == 200, r.text
    # 7001 (Mon 10-12) clashes with lab 7101 (Mon 11-13).
    assert combos(r) == [(7001, 7102), (7002, 7101), (7002, 7102)]
    first = r.json()[0]
    assert {c["component"] for c in first["courses"]} == {"LEC", "LAB"}
    assert any("confirm in SIGA" in n for n in first["notices"])


def test_professor_matches_any_instructor():
    # Iván is the second instructor of lab 7101 and the first of 7102.
    r = gen({"Biología": {"profesores": ["Ema"]}})
    assert {c["code"] for s in r.json() for c in s["courses"] if c["component"] == "LAB"} == {7102}


def test_filter_naming_only_a_lecture_keeps_all_labs():
    r = gen({"Biología": {"codes": [7002]}})
    assert combos(r) == [(7002, 7101), (7002, 7102)]


def test_filter_matching_nothing_is_400():
    r = gen({"Biología": {"codes": [9999]}})
    assert r.status_code == 400 and "Biología" in r.json()["detail"]


def test_no_compatible_pair_is_404():
    with TestingSessionLocal() as db:
        db.query(Course).filter(Course.code.in_([7002, 7102])).update({Course.is_active: False}, synchronize_session=False)
        db.commit()
    r = gen({"Biología": {}})
    assert r.status_code == 404 and "Biología" in r.json()["detail"]


def test_half_hours_back_to_back_and_partial_blocked_hour():
    r = gen({"Estadística": {}}, {"monday": [10]})
    # 4001 is 09:00-10:30 and overlaps the blocked 10:00-11:00 hour.
    assert combos(r) == [(4002,)]


def test_evening_and_sunday_extend_the_grid():
    r = gen({"Ética": {"codes": [5001]}, "Taller Nocturno": {}})
    assert r.status_code == 404  # 20:00-22:00 and 21:00-22:30 on Tuesday clash
    r = gen({"Ética": {"codes": [5002]}, "Taller Nocturno": {}})
    s = r.json()[0]
    assert s["day_labels"][-1] == "Sunday" and len(s["day_labels"]) == 7
    assert s["hour_labels"][0] == "7:00" and s["hour_labels"][-1] == "22:00"
    assert len(s["schedule_matrix"]) == len(s["hour_labels"])
    assert all(len(row) == 7 for row in s["schedule_matrix"])
    assert s["schedule_matrix"][1][6] == "Ética"  # Sunday 08:00


def test_split_date_ranges_do_not_conflict():
    r = gen({"Seminario A": {}, "Seminario B": {}})
    assert r.status_code == 200, r.text
    blocks = r.json()[0]["blocks"]
    assert sorted((b["course_code"], b["start_date"], b["end_date"]) for b in blocks) == [
        (6001, "2027-01-25", "2027-03-20"),
        (6101, "2027-03-22", "2027-06-02"),
    ]


def test_unscheduled_meetings_are_flagged():
    r = gen({"Proyecto": {}})
    s = r.json()[0]
    course = s["courses"][0]
    assert course["pending_schedule"] is True
    assert any(sch["day"] is None for sch in course["schedules"])
    assert [b["day"] for b in s["blocks"]] == ["Saturday"]
    assert any("to be determined" in n for n in s["notices"])


def test_block_instructors_are_returned():
    r = gen({"Biología": {"codes": [7101]}})
    labs = [c for s in r.json() for c in s["courses"] if c["code"] == 7101]
    assert labs[0]["schedules"][0]["instructors"] == ["Nora", "Iván"]


def _make_ambiguous():
    with TestingSessionLocal() as db:
        a = Subject(name="Biología", catalog_code="BIO1001")
        b = Subject(name="Biología", catalog_code="BIO2002")
        db.add_all([a, b])
        db.flush()
        db.query(Course).filter(Course.code.in_([7001, 7101])).update({Course.subject_id: a.id}, synchronize_session=False)
        db.query(Course).filter(Course.code.in_([7002, 7102])).update({Course.subject_id: b.id}, synchronize_session=False)
        db.commit()


def test_ambiguous_name_lists_catalog_codes():
    _make_ambiguous()
    r = gen({"Biología": {}})
    assert r.status_code == 400
    assert "BIO1001" in r.json()["detail"] and "BIO2002" in r.json()["detail"]


def test_catalog_code_disambiguates():
    _make_ambiguous()
    r = gen({"Biología": {"catalog_code": "BIO2002"}})
    assert r.status_code == 200, r.text
    assert combos(r) == [(7002, 7102)]
    assert {c["catalog_code"] for c in r.json()[0]["courses"]} == {"BIO2002"}


# ---- search endpoints with same-name subjects (fix-generator-same-name-subjects) ----

def test_subject_search_lists_each_catalog_subject():
    _make_ambiguous()
    hits = [h for h in client.get("/courses/search/subjects?query=biolog").json() if h["subject"] == "Biología"]
    assert sorted(h["catalog_code"] for h in hits) == ["BIO1001", "BIO2002"]
    assert all(h["count"] == 2 for h in hits)


def test_codes_and_teachers_narrowed_by_catalog_code():
    _make_ambiguous()
    codes = client.get("/courses/search/codes", params={"subject": "Biología", "catalog_code": "BIO2002"})
    assert sorted(c["code"] for c in codes.json()) == [7002, 7102]
    every = client.get("/courses/search/codes", params={"subject": "Biología"})
    assert len(every.json()) == 4
    teachers = client.get("/courses/search/teachers", params={"subject": "Biología", "catalog_code": "BIO2002"})
    assert teachers.status_code == 200


def test_offered_subject_without_professors_has_empty_teacher_list():
    with TestingSessionLocal() as db:
        db.query(Course).filter(Course.subject == "Biología").update({Course.teacher_id: None}, synchronize_session=False)
        db.commit()
    r = client.get("/courses/search/teachers", params={"subject": "Biología"})
    assert r.status_code == 200 and r.json() == []
    assert client.get("/courses/search/teachers", params={"subject": "Nope"}).status_code == 404
