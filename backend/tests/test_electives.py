"""Elective recommendations (openspec add-elective-explorer, tasks 2.1, 2.2 and 3.2)."""
import itertools
import logging
import time as clock
from datetime import time

import pytest

from tests.test_database import TestingSessionLocal, client
from tests.catalog_helpers import isolated_catalog  # noqa: F401  (autouse)

from app import subject_search
from app.main import app
from app.auth import get_current_user
from app.models.course import Course
from app.models.course_schedule import CourseSchedule
from app.models.profile import Profile
from app.models.program import Program, ProgramElective
from app.models.subject import Subject, SubjectKeyword
from app.models.term import Term
from app.routers import fit as fit_router

_n = itertools.count(1)
_codes = itertools.count(810000)


@pytest.fixture
def term():
    code = f"{2300 + next(_n)}-1"
    subject_search.invalidate()
    fit_router.clear_cache()
    app.dependency_overrides[get_current_user] = lambda: Profile(id=1, email="v@x.com", role="viewer")
    yield code
    app.dependency_overrides.pop(get_current_user, None)
    subject_search.invalidate()
    fit_router.clear_cache()


def offer(term_code, name, credits=None, meetings=(), keywords=(), component="LEC", subject=None):
    """One group of a (new or given) subject; meetings: (day, start hour, end hour)."""
    with TestingSessionLocal() as db:
        t = db.query(Term).filter(Term.code == term_code).first() or Term(code=term_code)
        s = db.get(Subject, subject) if subject else Subject(
            name=name, catalog_code=f"E{next(_codes)}", credits=credits,
            keywords=[SubjectKeyword(keyword=k, source="manual") for k in keywords])
        code = next(_codes)
        c = Course(code=code, subject=s.name, subject_ref=s, term=t, is_active=True, component=component)
        for day, a, b in meetings:
            if day is None:  # "to be determined"
                c.schedules.append(CourseSchedule())
            else:
                c.schedules.append(CourseSchedule(day=day, start_time=time(a), end_time=time(b)))
        db.add(c)
        db.commit()
        return {"subject_id": s.id, "catalog_code": s.catalog_code, "code": code}


def recommend(term_code, **body):
    r = client.post("/electives/recommend", json={"term": term_code, **body})
    assert r.status_code == 200, r.text
    return r.json()


def names(body):
    return [i["name"] for i in body["items"]]


def test_only_fitting_unpassed_unselected_subjects_with_reasons(term):
    taken = offer(term, "Core Monday", meetings=[("Monday", 7, 9)])
    offer(term, "Clash Monday", meetings=[("Monday", 8, 10)])
    passed = offer(term, "Already Passed", meetings=[("Friday", 7, 9)])
    offer(term, "Blocked Tuesday", meetings=[("Tuesday", 10, 12)])
    offer(term, "Fits Monday", credits=3, meetings=[("Monday", 10, 12)])
    offer(term, "Time TBD", meetings=[(None, 0, 0)])  # time to be determined: pending, never "fits"
    body = recommend(term, selected_codes=[taken["code"]], passed_codes=[passed["catalog_code"]],
                     freetime={"tuesday": [10, 11]}, missing_credits=4)
    assert names(body) == ["Fits Monday"]
    assert body["excluded"] == {"conflicts": 2, "pending": 1, "passed": 1}
    item = body["items"][0]
    assert item["reasons"] == ["Fits your week", "No extra days on campus", "3 credits (you need 4)"]
    assert [g["code"] for g in item["groups"]] and item["new_days"] == []
    assert body["open_mode"] is True and body["notice"].startswith("Choose your study plan")


def test_nothing_fits_reports_conflicts(term):
    offer(term, "Morning A", meetings=[("Monday", 7, 9)])
    offer(term, "Morning B", meetings=[("Monday", 7, 9)])
    body = recommend(term, freetime={"monday": [7, 8]})
    assert body["total"] == 0 and body["excluded"]["conflicts"] == 2


def test_ranking_theme_then_extra_days_then_credits(term):
    base = offer(term, "Base", meetings=[("Monday", 7, 9)])
    offer(term, "Zeta Theme Far", credits=3, meetings=[("Friday", 7, 9)], keywords=["robotics"])
    offer(term, "Alpha No Theme Same Day", credits=3, meetings=[("Monday", 10, 12)])
    offer(term, "Beta No Theme New Day Exact", credits=4, meetings=[("Thursday", 7, 9)])
    offer(term, "Gamma No Theme New Day Unknown", meetings=[("Thursday", 10, 12)])
    body = recommend(term, selected_codes=[base["code"]], interests="robotica robotics", missing_credits=4)
    assert names(body) == [
        "Zeta Theme Far", "Alpha No Theme Same Day", "Beta No Theme New Day Exact", "Gamma No Theme New Day Unknown"]
    assert "Matches your interests in its keywords" in body["items"][0]["reasons"]
    assert body["items"][0]["new_days"] == ["Friday"]


def test_program_list_and_category(term):
    a = offer(term, "Listed A", meetings=[("Monday", 7, 9)])
    b = offer(term, "Listed B", meetings=[("Tuesday", 7, 9)])
    offer(term, "Not Listed", meetings=[("Wednesday", 7, 9)])
    with TestingSessionLocal() as db:
        p = Program(code=f"P{term}", name="Prog", version="v1",
                    categories=[{"name": "Pro", "required_credits": 6}, {"name": "Hum", "required_credits": None}])
        p.electives = [ProgramElective(category="Pro", catalog_code=a["catalog_code"]),
                       ProgramElective(category="Hum", catalog_code=b["catalog_code"])]
        db.add(p)
        db.add(Program(code=f"EMPTY{term}", name="Empty", categories=[{"name": "Pro"}]))
        db.commit()
    body = recommend(term, program=f"P{term}")
    assert names(body) == ["Listed A", "Listed B"] and body["open_mode"] is False
    assert body["program"]["version"] == "v1" and "Counts in Pro" in body["items"][0]["reasons"]
    assert names(recommend(term, program=f"P{term}", category="Hum")) == ["Listed B"]
    # A program without a list: open exploration, labelled.
    empty = recommend(term, program=f"EMPTY{term}")
    assert empty["open_mode"] is True and len(empty["items"]) == 3 and "not verified" in empty["notice"]
    assert client.post("/electives/recommend", json={"term": term, "program": "NOPE"}).status_code == 404
    assert client.post("/electives/recommend", json={"term": term, "program": f"P{term}", "category": "X"}).status_code == 404


def test_request_data_is_neither_stored_nor_logged(term, caplog):
    offer(term, "Anything", meetings=[("Monday", 7, 9)])
    secret_code, secret_interest = "PASSED-SECRET-123", "interest-secret-xyz"
    with TestingSessionLocal() as db:
        before = {m.__tablename__: db.query(m).count() for m in (Program, ProgramElective, Subject, SubjectKeyword, Course)}
    with caplog.at_level(logging.DEBUG):
        recommend(term, passed_codes=[secret_code], interests=secret_interest, missing_credits=7)
        client.post("/electives/combinations", json={
            "term": term, "passed_codes": [secret_code], "interests": secret_interest, "target_credits": 3})
    assert secret_code not in caplog.text and secret_interest not in caplog.text
    with TestingSessionLocal() as db:
        after = {m.__tablename__: db.query(m).count() for m in (Program, ProgramElective, Subject, SubjectKeyword, Course)}
    assert before == after


def test_requires_authentication(term, monkeypatch):
    app.dependency_overrides.pop(get_current_user, None)
    monkeypatch.delenv("AUTH_DISABLED", raising=False)
    assert client.post("/electives/recommend", json={}).status_code == 401


@pytest.mark.parametrize("body", [
    {"passed_codes": ["x"] * 301}, {"interests": "x" * 101}, {"selected_codes": list(range(21))},
    {"page_size": 51}, {"freetime": {"monday": [25]}},
])
def test_bounds_are_422(term, body):
    assert client.post("/electives/recommend", json=body).status_code == 422


# --- Combinations (2.2) and adding them to the selection (3.2) --------------

def test_four_missing_credits(term):
    for i, credits in enumerate([1, 2, 2, 3, 4, 5, 6, 7]):
        offer(term, f"Credits {credits} #{i}", credits=credits, meetings=[("Monday", 7 + i, 8 + i)])
    offer(term, "Unknown credits", meetings=[("Friday", 7, 9)])
    r = client.post("/electives/combinations", json={"term": term, "target_credits": 4})
    assert r.status_code == 200, r.text
    proposals = r.json()["proposals"]
    assert proposals
    for p in proposals:
        assert 4 <= p["total_credits"] <= 6
        assert p["total_credits"] == sum(s["credits"] for s in p["subjects"])
        assert all(s["name"] != "Unknown credits" for s in p["subjects"])
    # Closest totals first.
    assert proposals[0]["total_credits"] == 4


def test_proposal_added_to_the_selection_generates_without_conflicts(term):
    base = offer(term, "Core", meetings=[("Monday", 7, 9)])
    # Two groups each; only one of each fits next to the other subject.
    a = offer(term, "Elective A", credits=2, meetings=[("Tuesday", 7, 9)])
    offer(term, None, subject=a["subject_id"], meetings=[("Monday", 8, 10)])
    b = offer(term, "Elective B", credits=2, meetings=[("Tuesday", 8, 10)])
    offer(term, None, subject=b["subject_id"], meetings=[("Wednesday", 7, 9)])
    r = client.post("/electives/combinations", json={
        "term": term, "target_credits": 4, "selected_codes": [base["code"]], "freetime": {"friday": [7]}})
    proposal = r.json()["proposals"][0]
    assert sorted(s["name"] for s in proposal["subjects"]) == ["Elective A", "Elective B"]
    prefs = {"Core": {"codes": [base["code"]]}}
    for s in proposal["subjects"]:
        prefs[s["name"]] = {"codes": [g["code"] for g in s["groups"]]}
    gen = client.post("/generate-schedules", json={"term": term, "preferencias": prefs, "freetime": {"friday": [7]}})
    assert gen.status_code == 200, gen.text
    assert len(gen.json()) >= 1


def test_combinations_respect_the_time_bound(term):
    with TestingSessionLocal() as db:
        t = Term(code=term)
        for i in range(80):
            s = Subject(name=f"One credit {i:02d}", catalog_code=f"TB{i}{term}", credits=1)
            c = Course(code=890000 + i, subject=s.name, subject_ref=s, term=t, is_active=True, component="LEC")
            c.schedules.append(CourseSchedule(day="Saturday", start_time=time(7 + i % 12), end_time=time(8 + i % 12)))
            db.add(c)
        db.commit()
    start = clock.perf_counter()
    r = client.post("/electives/combinations", json={"term": term, "target_credits": 30})
    elapsed = clock.perf_counter() - start
    assert r.status_code == 200 and r.json()["proposals"] == []  # 4 subjects can never reach 30
    assert r.json()["truncated"] is True and elapsed < 2.5, elapsed


def test_study_plan_and_prerequisite_exclusions_and_generator_courses(term):
    from app.models.curriculum import Curriculum, CurriculumItem, CurriculumSemester
    from app.models.profile_curriculum import ProfileCurriculum

    plan_subj = offer(term, "Plan Core", credits=3, meetings=[("Monday", 7, 9)])
    with_prereq = offer(term, "Advanced Topic", credits=3, meetings=[("Tuesday", 10, 12)])
    open_elective = offer(term, "Music Appreciation", credits=2, meetings=[("Wednesday", 10, 12)])
    # Flexible Generator course: Monday 10-12 or Tuesday 10-12 -> Wednesday 10-12 fits!
    gen_a = offer(term, "Flexible Math", meetings=[("Monday", 10, 12)])
    offer(term, None, subject=gen_a["subject_id"], meetings=[("Tuesday", 10, 12)])

    with TestingSessionLocal() as db:
        p = db.query(Profile).filter(Profile.id == 1).first()
        if p is None:
            p = Profile(id=1, name="V", email="v@x.com", role="viewer")
            p.set_password("Secret123!")
            db.add(p)
            db.flush()
        db.query(Subject).filter(Subject.id == with_prereq["subject_id"]).update(
            {Subject.prerequisites: "REQUIRES: Intro"}, synchronize_session=False
        )
        cur = Curriculum(program_code="ING-INF", program_name="Ing Inf", version="2025-1")
        sem = CurriculumSemester(number=1, credit_limit=16, items=[
            CurriculumItem(position=0, name="Plan Core", kind="subject", credits=3, catalog_code=plan_subj["catalog_code"]),
        ])
        cur.semesters.append(sem)
        db.add(cur)
        db.add(ProfileCurriculum(profile_id=1, program_code="ING-INF", version="2025-1", passed_keys=[]))
        db.commit()

    try:
        body = recommend(term, courses=[{"subject": "Flexible Math"}])
        assert names(body) == ["Music Appreciation"]
        assert body["study_plan"] == "Ing Inf · 2025-1"
        assert "outside your study plan" in body["notice"]
    finally:
        with TestingSessionLocal() as db:
            db.query(ProfileCurriculum).filter(ProfileCurriculum.profile_id == 1).delete()
            db.query(CurriculumItem).delete()
            db.query(CurriculumSemester).delete()
            db.query(Curriculum).delete()
            db.commit()


# ── openspec study-plan-admin-and-passed-subjects ───────────────────────────

def test_only_fitting_off_lists_non_fitting_after_fitting(term):
    taken = offer(term, "Core Monday", meetings=[("Monday", 7, 9)])
    offer(term, "Clash Monday", meetings=[("Monday", 8, 10)])
    offer(term, "Fits Friday", meetings=[("Friday", 7, 9)])
    offer(term, "Time TBD", meetings=[(None, 0, 0)])
    body = recommend(term, selected_codes=[taken["code"]], only_fitting=False)
    assert names(body) == ["Fits Friday", "Time TBD", "Clash Monday"]
    assert [i["verdict"] for i in body["items"]] == ["fits", "pending", "conflicts"]
    clash = body["items"][2]
    assert clash["groups"] == [] and clash["reasons"][0] == "Clashes with your week"
    assert body["excluded"] == {"conflicts": 0, "pending": 0, "passed": 0}
    # Default stays fit-only
    assert names(recommend(term, selected_codes=[taken["code"]])) == ["Fits Friday"]


def test_combinations_ignore_only_fitting(term):
    taken = offer(term, "Core Monday", meetings=[("Monday", 7, 9)])
    offer(term, "Clash Three", credits=3, meetings=[("Monday", 8, 10)])
    offer(term, "Fit Three", credits=3, meetings=[("Friday", 7, 9)])
    r = client.post("/electives/combinations", json={
        "term": term, "selected_codes": [taken["code"]], "target_credits": 3, "only_fitting": False})
    assert r.status_code == 200, r.text
    assert [[s["name"] for s in p["subjects"]] for p in r.json()["proposals"]] == [["Fit Three"]]


def test_profile_passed_subjects_are_not_recommended(term):
    from app.models.curriculum import Curriculum, CurriculumItem, CurriculumSemester
    from app.models.profile_curriculum import ProfileCurriculum

    in_plan = offer(term, "Plan Elective Taken", credits=2, meetings=[("Monday", 7, 9)])
    extra = offer(term, "Extra Taken", credits=2, meetings=[("Tuesday", 7, 9)])
    offer(term, "Still Open", credits=2, meetings=[("Wednesday", 7, 9)])
    with TestingSessionLocal() as db:
        if db.get(Profile, 1) is None:
            p = Profile(id=1, name="V", email="v@x.com", role="viewer")
            p.set_password("Secret123!")
            db.add(p)
        cur = Curriculum(program_code="ING-X", program_name="Ing X", version="2025-1")
        # an elective-kind item with a code: not a plan subject, but passed
        cur.semesters.append(CurriculumSemester(number=1, credit_limit=4, items=[
            CurriculumItem(position=0, name="Plan Elective Taken", kind="elective", credits=2,
                           catalog_code=in_plan["catalog_code"]),
        ]))
        db.add(cur)
        db.add(ProfileCurriculum(
            profile_id=1, program_code="ING-X", version="2025-1", passed_keys=[in_plan["catalog_code"]],
            extra_subjects=[{"catalog_code": extra["catalog_code"], "name": "Extra Taken", "slot_key": None}],
        ))
        db.commit()
    try:
        body = recommend(term)
        assert names(body) == ["Still Open"]
        assert body["excluded"]["passed"] == 2
    finally:
        with TestingSessionLocal() as db:
            db.query(ProfileCurriculum).filter(ProfileCurriculum.profile_id == 1).delete()
            db.query(CurriculumItem).delete()
            db.query(CurriculumSemester).delete()
            db.query(Curriculum).delete()
            db.commit()
