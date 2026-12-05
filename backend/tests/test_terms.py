# tests/test_terms.py
"""Term-aware catalog API (openspec change add-term-aware-catalog, tasks 3.1-3.6)."""
from datetime import time

import pytest
from sqlalchemy import event

from tests.test_database import TestingSessionLocal, client, engine_test

from app.main import app
from app.auth import get_current_creator, get_current_user
from app.models.comment import Comment
from app.models.course import Course
from app.models.course_schedule import CourseSchedule
from app.models.profile import Profile
from app.models.schedule_instructor import ScheduleInstructor
from app.models.subject import Subject
from app.models.teacher import Teacher
from app.models.term import Term

CREATOR = Profile(id=1, email="c@x.com", role="creator")


def _wipe(db):
    db.query(Comment).delete()
    db.query(ScheduleInstructor).delete()
    db.query(CourseSchedule).delete()
    db.query(Course).delete()
    db.query(Subject).delete()
    db.query(Term).delete()
    db.query(Teacher).delete()
    db.commit()


@pytest.fixture
def db():
    session = TestingSessionLocal()
    _wipe(session)
    yield session
    _wipe(session)
    session.close()


@pytest.fixture
def as_creator():
    app.dependency_overrides[get_current_creator] = lambda: CREATOR
    app.dependency_overrides[get_current_user] = lambda: CREATOR
    yield
    app.dependency_overrides.pop(get_current_creator, None)
    app.dependency_overrides.pop(get_current_user, None)


@pytest.fixture
def two_terms(db):
    """Active 2027-1 and inactive 2027-2, each with groups; 'Física' only in 2027-1."""
    t1 = Term(code="2027-1", is_active=True)
    t2 = Term(code="2027-2", is_active=False)
    ana, luis = Teacher(full_name="Ana Pérez"), Teacher(full_name="Luis Gómez")
    db.add_all([t1, t2, ana, luis])
    db.flush()

    def group(term, subject, code, teacher, day="Monday", start=7, room=None, **extra):
        c = Course(subject=subject, code=code, teacher_id=teacher.id, term=term, **extra)
        block = CourseSchedule(day=day, start_time=time(start), end_time=time(start + 2), location=room)
        block.instructors.append(ScheduleInstructor(teacher_id=teacher.id, position=0))
        c.schedules.append(block)
        db.add(c)
        return c

    group(t1, "Física", 5065, ana, room="E-418")
    group(t1, "Cálculo", 5070, luis, day="Tuesday")
    group(t1, "Cálculo", 5071, ana, day="Wednesday", is_active=False)
    group(t2, "Física", 5065, luis, room="E-500")
    group(t2, "Química", 6001, luis, room="Q-101")
    db.commit()
    return t1, t2


# ---- 3.1 reads scoped to a term -------------------------------------------

def test_all_defaults_to_active_term(two_terms):
    body = client.get("/courses/all").json()
    assert sorted(c["code"] for c in body) == [5065, 5070]  # inactive 5071 excluded
    assert {c["term"] for c in body} == {"2027-1"}


def test_all_with_explicit_term(two_terms):
    body = client.get("/courses/all", params={"term": "2027-2"}).json()
    assert sorted(c["subject"] for c in body) == ["Física", "Química"]


def test_unknown_term_is_404(two_terms):
    for path, params in [
        ("/courses/all", {}),
        ("/courses", {}),
        ("/courses/search/subjects", {"query": "f"}),
        ("/courses/search/codes", {"subject": "Física"}),
        ("/courses/search/teachers", {"subject": "Física"}),
        ("/courses/search/locations", {"query": "e"}),
    ]:
        r = client.get(path, params={**params, "term": "1999-9"})
        assert r.status_code == 404, path


def test_subject_only_in_other_term_is_hidden(two_terms):
    assert client.get("/courses/search/subjects", params={"query": "qui"}).json() == []
    hits = client.get("/courses/search/subjects", params={"query": "qui", "term": "2027-2"}).json()
    assert hits == [{"subject": "Química", "count": 1, "catalog_code": None, "credits": None}]


def test_search_codes_teachers_locations_scoped(two_terms):
    codes = client.get("/courses/search/codes", params={"subject": "Física"}).json()
    assert [c["code"] for c in codes] == [5065]
    teachers = client.get("/courses/search/teachers", params={"subject": "Física"}).json()
    assert [t["full_name"] for t in teachers] == ["Ana Pérez"]
    rooms = client.get("/courses/search/locations", params={"query": "e-"}).json()
    assert rooms == [{"location": "E-418"}]
    assert client.get("/courses/search/codes", params={"subject": "Química"}).status_code == 404
    # Subject counts consider only active groups.
    assert client.get("/courses/search/subjects", params={"query": "cal"}).json() == [
        {"subject": "Cálculo", "count": 1, "catalog_code": None, "credits": None}
    ]


def test_teacher_names_not_scoped(two_terms):
    names = client.get("/courses/search/teacher-names", params={"query": "gomez"}).json()
    assert names == [{"full_name": "Luis Gómez"}]


# ---- 3.2 per-term code uniqueness -------------------------------------------

def _payload(code, **extra):
    return {
        "subject": "Redes",
        "code": code,
        "teacher_name": "Marta Ruiz",
        "schedules": [{"day": "Friday", "start_time": "07:00", "end_time": "09:00"}],
        **extra,
    }


def test_create_duplicate_code_same_term(two_terms, as_creator):
    r = client.post("/courses", json=_payload(5065))
    assert r.status_code == 400
    assert r.json()["detail"] == "Course code already exists"


def test_create_same_code_other_term(two_terms, as_creator):
    r = client.post("/courses", json=_payload(5070, term="2027-2"))
    assert r.status_code == 200, r.text
    assert r.json()["course"]["term"] == "2027-2"


def test_create_unknown_term(two_terms, as_creator):
    assert client.post("/courses", json=_payload(7001, term="1999-9")).status_code == 404


def test_create_sets_subject_and_primary_instructor(two_terms, as_creator):
    course = client.post("/courses", json=_payload(7001)).json()["course"]
    assert course["term"] == "2027-1"
    assert course["schedules"][0]["instructors"] == ["Marta Ruiz"]
    with TestingSessionLocal() as s:
        row = s.query(Course).filter(Course.code == 7001).one()
        assert row.subject_ref.name == "Redes"


def test_update_code_uniqueness_is_per_term(two_terms, as_creator):
    other = client.post("/courses", json=_payload(7002, term="2027-2")).json()["course"]
    # 5070 exists only in 2027-1, so it is free in 2027-2.
    r = client.put(f"/courses/{other['id']}", json={"code": 5070})
    assert r.status_code == 200, r.text
    # 6001 is taken in 2027-2.
    r = client.put(f"/courses/{other['id']}", json={"code": 6001})
    assert r.status_code == 400


def test_update_teacher_moves_primary_instructor(two_terms, as_creator):
    created = client.post("/courses", json=_payload(7003)).json()["course"]
    r = client.put(f"/courses/{created['id']}", json={"teacher_name": "Pedro Sol"})
    assert r.status_code == 200, r.text
    block = r.json()["course"]["schedules"][0]
    assert block["instructors"] == ["Pedro Sol"]
    assert r.json()["course"]["teacher_full_name"] == "Pedro Sol"


def test_bulk_per_term(two_terms, as_creator):
    r = client.post("/courses/bulk", json=[_payload(5065), _payload(5065, term="2027-2"), _payload(7010)])
    body = r.json()
    # 5065 exists in both terms; 7010 is new.
    assert body["created_count"] == 1
    assert [e["index"] for e in body["errors"]] == [0, 1]


# ---- 3.3 terms ---------------------------------------------------------------

def test_list_terms_public(two_terms):
    body = client.get("/terms").json()
    assert body["active"] == "2027-1"
    assert [t["code"] for t in body["terms"]] == ["2027-2", "2027-1"]


def test_activate_term_switches_single_active(two_terms, as_creator):
    r = client.post("/terms/2027-2/activate")
    assert r.status_code == 200
    assert r.json()["active"] == "2027-2"
    assert [t["is_active"] for t in r.json()["terms"]] == [True, False]
    assert sorted(c["code"] for c in client.get("/courses/all").json()) == [5065, 6001]


def test_activate_unknown_term(two_terms, as_creator):
    assert client.post("/terms/1999-9/activate").status_code == 404


def test_viewer_cannot_activate(two_terms):
    from fastapi import HTTPException

    def deny():
        raise HTTPException(status_code=403, detail="Forbidden")

    app.dependency_overrides[get_current_creator] = deny
    try:
        assert client.post("/terms/2027-2/activate").status_code == 403
    finally:
        app.dependency_overrides.pop(get_current_creator, None)


# ---- 3.4 paginated listing -----------------------------------------------------

def test_listing_page_limits(two_terms):
    assert client.get("/courses", params={"page_size": 500}).status_code == 422
    assert client.get("/courses", params={"page": 0}).status_code == 422
    assert client.get("/courses", params={"q": "x" * 101}).status_code == 422


def test_listing_pages_and_total(two_terms):
    body = client.get("/courses", params={"page_size": 1}).json()
    assert body["term"] == "2027-1"
    assert body["total"] == 2
    assert [c["code"] for c in body["items"]] == [5070]  # ordered by subject: Cálculo, Física
    body = client.get("/courses", params={"page_size": 1, "page": 2}).json()
    assert [c["code"] for c in body["items"]] == [5065]
    assert client.get("/courses", params={"page": 9}).json()["items"] == []


def test_listing_query_ignores_accents(two_terms):
    body = client.get("/courses", params={"q": "fisica"}).json()
    assert [c["subject"] for c in body["items"]] == ["Física"]
    assert client.get("/courses", params={"q": "PEREZ"}).json()["total"] == 1
    assert client.get("/courses", params={"q": "5070"}).json()["total"] == 1


def _count_queries(fn):
    statements = []
    listener = lambda *args, **kwargs: statements.append(1)  # noqa: E731
    event.listen(engine_test, "before_cursor_execute", listener)
    try:
        fn()
    finally:
        event.remove(engine_test, "before_cursor_execute", listener)
    return len(statements)


def test_listing_query_count_independent_of_page_size(db):
    term = Term(code="2027-1", is_active=True)
    teacher = Teacher(full_name="Ana")
    db.add_all([term, teacher])
    db.flush()
    for i in range(30):
        c = Course(subject=f"S{i:02d}", code=8000 + i, teacher_id=teacher.id, term=term)
        block = CourseSchedule(day="Monday", start_time=time(7), end_time=time(9))
        block.instructors.append(ScheduleInstructor(teacher_id=teacher.id, position=0))
        c.schedules.append(block)
        db.add(c)
    db.commit()
    small = _count_queries(lambda: client.get("/courses", params={"page_size": 2}))
    large = _count_queries(lambda: client.get("/courses", params={"page_size": 30}))
    assert small == large


# ---- 3.5 response fields -------------------------------------------------------

def test_block_with_two_instructors(db):
    term = Term(code="2027-1", is_active=True)
    ana, luis = Teacher(full_name="Ana"), Teacher(full_name="Luis")
    subject = Subject(name="Física", catalog_code="MATFIS1001")
    db.add_all([term, ana, luis, subject])
    db.flush()
    c = Course(subject="Física", code=5065, teacher_id=ana.id, term=term, subject_ref=subject,
               section="1-LEC", component="LEC", status="Abierta")
    block = CourseSchedule(day="Monday", start_time=time(7), end_time=time(9))
    block.instructors.append(ScheduleInstructor(teacher_id=ana.id, position=0))
    block.instructors.append(ScheduleInstructor(teacher_id=luis.id, position=1))
    c.schedules.append(block)
    db.add(c)
    db.commit()

    body = client.get(f"/courses/{c.id}").json()
    assert body["teacher_full_name"] == "Ana"
    assert body["schedules"][0]["instructors"] == ["Ana", "Luis"]
    assert (body["catalog_code"], body["section"], body["component"], body["status"]) == (
        "MATFIS1001", "1-LEC", "LEC", "Abierta",
    )
    # Previous fields are still there.
    assert {"id", "subject", "code", "teacher_full_name", "schedules"} <= body.keys()


# ---- 3.6 generation filtered by term -------------------------------------------

def test_generation_uses_active_term(two_terms, as_creator):
    r = client.post("/generate-schedules", json={"preferencias": {"Física": {}}})
    assert r.status_code == 200, r.text
    codes = {c["code"] for s in r.json() for c in s["courses"]}
    teachers = {c["teacher_name"] for s in r.json() for c in s["courses"]}
    assert codes == {5065}
    assert teachers == {"Ana Pérez"}  # 5065 of 2027-2 (Luis) never returned


def test_generation_with_explicit_term(two_terms, as_creator):
    r = client.post("/generate-schedules", json={"preferencias": {"Química": {}}, "term": "2027-2"})
    assert r.status_code == 200, r.text
    assert {c["code"] for s in r.json() for c in s["courses"]} == {6001}
    r = client.post("/generate-schedules", json={"preferencias": {"Química": {}}})
    assert r.status_code == 400  # not offered in the active term


def test_generation_unknown_term(two_terms, as_creator):
    r = client.post("/generate-schedules", json={"preferencias": {"Física": {}}, "term": "1999-9"})
    assert r.status_code == 404


# ---- generalize-conflict-engine 3.2: manual block rules ---------------------------

def _block(day, start, end, d0=None, d1=None):
    b = {"day": day, "start_time": start, "end_time": end}
    if d0:
        b.update(start_date=d0, end_date=d1)
    return b


def _course(code, *blocks, teacher="Marta Ruiz", term=None):
    p = {"subject": "Redes", "code": code, "teacher_name": teacher, "schedules": list(blocks)}
    if term:
        p["term"] = term
    return p


def test_sunday_and_evening_blocks_accepted(two_terms, as_creator):
    r = client.post("/courses", json=_course(7101, _block("Sunday", "08:00", "10:00"), _block("Tuesday", "20:00", "22:00")))
    assert r.status_code == 200, r.text


def test_spanish_day_lists_valid_values(two_terms, as_creator):
    r = client.post("/courses", json=_course(7102, _block("Miercoles", "08:00", "10:00")))
    assert r.status_code == 400
    assert "Monday" in r.json()["detail"] and "Sunday" in r.json()["detail"]


def test_inverted_times_rejected(two_terms, as_creator):
    assert client.post("/courses", json=_course(7103, _block("Monday", "10:00", "09:00"))).status_code == 400


def test_dates_must_come_in_pairs_and_in_order(two_terms, as_creator):
    half = _block("Monday", "08:00", "10:00")
    half["start_date"] = "2027-02-01"
    assert client.post("/courses", json=_course(7104, half)).status_code == 400
    inverted = _block("Monday", "08:00", "10:00", "2027-03-01", "2027-02-01")
    assert client.post("/courses", json=_course(7105, inverted)).status_code == 400


def test_own_blocks_same_time_different_weeks(two_terms, as_creator):
    r = client.post("/courses", json=_course(
        7106,
        _block("Thursday", "09:00", "11:00", "2027-01-25", "2027-03-20"),
        _block("Thursday", "09:00", "11:00", "2027-03-22", "2027-06-02"),
    ))
    assert r.status_code == 200, r.text
    dates = sorted((s["start_date"], s["end_date"]) for s in client.get(f"/courses/{r.json()['course']['id']}").json()["schedules"])
    assert dates == [("2027-01-25", "2027-03-20"), ("2027-03-22", "2027-06-02")]


def test_own_blocks_overlap_without_dates(two_terms, as_creator):
    r = client.post("/courses", json=_course(7107, _block("Monday", "08:00", "10:00"), _block("Monday", "09:00", "11:00")))
    assert r.status_code == 400
    assert r.json()["detail"] == "Overlap between the course's own schedule blocks."


def test_teacher_overlap_only_within_term(two_terms, as_creator):
    # Luis Gómez teaches 6001 in 2027-2 (Monday 07:00-09:00) and 5070 in 2027-1 (Tuesday 07:00-09:00).
    same_term = client.post("/courses", json=_course(7108, _block("Tuesday", "08:00", "10:00"), teacher="Luis Gómez"))
    assert same_term.status_code == 400
    assert same_term.json()["detail"] == "Overlap with the teacher's existing schedule."
    other_term = client.post("/courses", json=_course(7109, _block("Monday", "08:00", "10:00"), teacher="Luis Gómez"))
    assert other_term.status_code == 200, other_term.text
