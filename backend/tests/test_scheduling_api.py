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


def _make_merged():
    from app.models.subject import SubjectCatalogCode
    with TestingSessionLocal() as db:
        bio = db.query(Subject).filter(Subject.normalized_name == "biologia").first()
        if bio is None:
            bio = Subject(name="Biología", catalog_code="BIO1001")
            db.add(bio)
            db.flush()
        else:
            bio.catalog_code = "BIO1001"
            db.flush()
        existing = {a.catalog_code for a in bio.catalog_code_aliases}
        for code in ("BIO1001", "BIO2002"):
            if code not in existing:
                bio.catalog_code_aliases.append(SubjectCatalogCode(catalog_code=code))
        db.query(Course).filter(Course.code.in_([7001, 7101, 7002, 7102])).update(
            {Course.subject_id: bio.id}, synchronize_session=False
        )
        db.commit()


def test_merged_subject_combines_all_catalog_groups():
    _make_merged()
    r = gen({"Biología": {}})
    assert r.status_code == 200, r.text
    found = combos(r)
    assert (7001, 7101) in found or (7002, 7102) in found
    # Case- and accent-insensitive name also resolves the canonical subject.
    r2 = gen({"BIOLOGIA": {"catalog_code": "BIO2002"}})
    assert r2.status_code == 200, r2.text
    assert len(combos(r2)) >= 2


# ---- search endpoints with merged subjects ----

def test_subject_search_lists_one_canonical_subject():
    _make_merged()
    hits = [h for h in client.get("/courses/search/subjects?query=biolog").json() if h["subject"] == "Biología"]
    assert len(hits) == 1
    assert hits[0]["catalog_code"] == "BIO1001"
    assert hits[0]["count"] == 4


def test_codes_and_teachers_resolve_canonical_subject_and_aliases():
    _make_merged()
    every = client.get("/courses/search/codes", params={"subject": "Biología"})
    assert sorted(c["code"] for c in every.json()) == [7001, 7002, 7101, 7102]
    alias = client.get("/courses/search/codes", params={"subject": "Biología", "catalog_code": "BIO2002"})
    assert sorted(c["code"] for c in alias.json()) == [7001, 7002, 7101, 7102]
    teachers = client.get("/courses/search/teachers", params={"subject": "biologia", "catalog_code": "BIO2002"})
    assert teachers.status_code == 200


def test_offered_subject_without_professors_has_empty_teacher_list():
    with TestingSessionLocal() as db:
        db.query(Course).filter(Course.subject == "Biología").update({Course.teacher_id: None}, synchronize_session=False)
        db.commit()
    r = client.get("/courses/search/teachers", params={"subject": "Biología"})
    assert r.status_code == 200 and r.json() == []
    assert client.get("/courses/search/teachers", params={"subject": "Nope"}).status_code == 404


def _set_credits(**by_normalized_name):
    with TestingSessionLocal() as db:
        for key, value in by_normalized_name.items():
            db.query(Subject).filter(Subject.normalized_name == key).update(
                {Subject.credits: value}, synchronize_session=False
            )
        db.commit()


def test_schedule_credits_counted_once_across_components():
    _set_credits(biologia=4, estadistica=3)
    r = gen({"Biología": {}, "Estadística": {"codes": [4002]}})
    assert r.status_code == 200, r.text
    first = r.json()[0]
    assert first["total_credits"] == 7
    by_subject = {c["subject"]: c["credits"] for c in first["courses"]}
    assert by_subject == {"Biología": 4, "Estadística": 3}


def test_schedule_credits_none_when_unknown():
    r = gen({"Biología": {}})
    assert r.status_code == 200, r.text
    first = r.json()[0]
    assert first["total_credits"] is None
    assert all(c["credits"] is None for c in first["courses"])


def test_schedule_credits_partial_metadata():
    _set_credits(biologia=4)
    r = gen({"Biología": {}, "Estadística": {"codes": [4002]}})
    assert r.status_code == 200, r.text
    first = r.json()[0]
    assert first["total_credits"] == 4
    credits_by_code = {c["code"]: c["credits"] for c in first["courses"]}
    assert credits_by_code[4002] is None
    assert all(v == 4 for code, v in credits_by_code.items() if code != 4002)


def test_schedule_credits_zero_is_known():
    _set_credits(proyecto=0)
    r = gen({"Proyecto": {}})
    assert r.status_code == 200, r.text
    first = r.json()[0]
    assert first["total_credits"] == 0
    assert first["courses"][0]["credits"] == 0


def test_subject_search_includes_credits():
    _set_credits(biologia=4)
    bio = client.get("/courses/search/subjects", params={"query": "Biol"}).json()
    assert bio[0]["subject"] == "Biología" and bio[0]["credits"] == 4
    est = client.get("/courses/search/subjects", params={"query": "Estad"}).json()
    assert est[0]["subject"] == "Estadística" and est[0]["credits"] is None
