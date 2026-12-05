"""Snapshot publication (openspec add-siga-ingestion, tasks 3.2-3.4).

Each test works in its own term, areas and instructor names, so it never
collides with catalog rows created by other tests in the shared database.
"""
import copy
import itertools
import json
from datetime import time
from pathlib import Path

import pytest

from tests.test_database import TestingSessionLocal
from tests.catalog_helpers import isolated_catalog  # noqa: F401  (autouse)

import app.catalog_publish as cp
from app.catalog_snapshot import validate
from app.models.catalog_publication import CatalogPublication
from app.models.comment import Comment
from app.models.course import Course
from app.models.course_schedule import CourseSchedule
from app.models.profile import Profile, UserRole
from app.models.schedule_instructor import ScheduleInstructor
from app.models.subject import Subject
from app.models.teacher import Teacher
from app.models.term import Term

SAMPLE = Path(__file__).resolve().parent / "fixtures" / "sample_snapshot.json"
_counter = itertools.count(1)


@pytest.fixture
def snap():
    """The sample snapshot with a unique term, area codes and instructor names."""
    n = next(_counter)
    data = json.loads(SAMPLE.read_text(encoding="utf-8"))
    data["term"] = f"{3000 + n}-1"
    for area in data["areas"]:
        area["code"] = f"{area['code']}{n}"
    for g in data["groups"]:
        g["area"] = f"{g['area']}{n}"
    for s in data.get("subjects", []):
        s["area"] = f"{s['area']}{n}"
        if "prerequisite_codes" in s:
            s["prerequisite_codes"] = [f"MATFIS{n}{c[6:]}" for c in s["prerequisite_codes"]]
    for b in data["blocks"]:
        b["instructors"] = [f"{name} {n}" if name != "Personal" else name for name in b["instructors"]]
    data["_n"] = n
    return data


def write(tmp_path, data, name="snap.json"):
    data = {k: v for k, v in data.items() if not k.startswith("_")}
    path = tmp_path / name
    path.write_text(json.dumps(data), encoding="utf-8")
    return str(path)


def answers(*replies):
    it = iter(replies)
    return lambda prompt: next(it)


def catalog_state(db, term_code):
    term = db.query(Term).filter(Term.code == term_code).first()
    if term is None:
        return None
    rows = []
    for c in db.query(Course).filter(Course.term_id == term.id).order_by(Course.code):
        blocks = [
            (s.day, s.start_time, s.end_time, s.start_date, s.end_date, s.location,
             [i.teacher.full_name for i in sorted(s.instructors, key=lambda i: i.position)])
            for s in sorted(c.schedules, key=lambda s: s.id)
        ]
        rows.append((
            c.id, c.code, c.subject, c.subject_id, c.subject_ref.catalog_code, c.subject_ref.name,
            c.teacher.full_name if c.teacher else None, c.section, c.component, c.status,
            c.is_active, blocks,
        ))
    return rows


def publish(db, path, *replies, dry_run=False):
    return cp.publish(db, path, dry_run=dry_run, confirm=answers(*replies))


def add_manual_course(db, term_code, code, subject, teacher, day="Monday"):
    """A group typed by hand before ingestion: subject without catalog code."""
    term = db.query(Term).filter(Term.code == term_code).first() or Term(code=term_code)
    t = Teacher(full_name=teacher)
    s = Subject(name=subject)
    course = Course(code=code, subject=subject, subject_ref=s, term=term, teacher=t, component="LEC")
    block = CourseSchedule(day=day, start_time=time(7), end_time=time(9), location="Aula 1")
    block.instructors.append(ScheduleInstructor(teacher=t, position=0))
    course.schedules.append(block)
    db.add(course)
    db.commit()
    return course


def test_first_publication_creates_term_groups_and_record(tmp_path, snap):
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        assert publish(db, path, "publish") == 0
        term = db.query(Term).filter(Term.code == snap["term"]).one()
        assert term.is_active is False  # never switches the active term
        courses = {c.code: c for c in db.query(Course).filter(Course.term_id == term.id)}
        assert set(courses) == {1001, 1002, 1003}
        n = snap["_n"]
        calc = courses[1001]
        assert calc.subject_ref.catalog_code == f"MATFIS{n}EI21302"
        assert calc.teacher.full_name == f"ANA MARIA PEREZ GOMEZ {n}"
        assert [i.teacher.full_name for i in calc.schedules[0].instructors] == [
            f"ANA MARIA PEREZ GOMEZ {n}", f"LUIS CARLOS ROJAS {n}"]
        assert courses[1002].subject_id == calc.subject_id  # same catalog code, one subject
        fis = courses[1003]
        assert fis.teacher is None  # "Personal" means no instructor
        assert all(s.day is None and s.start_time is None for s in fis.schedules)
        run = db.query(CatalogPublication).filter(CatalogPublication.term_id == term.id).one()
        assert run.counts["new"] == 3 and run.reverted_at is None
        assert sorted(run.previous_state["courses_created"]) == sorted(c.id for c in courses.values())


def test_same_snapshot_twice_changes_nothing(tmp_path, snap, capsys):
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        publish(db, path, "publish")
        before = catalog_state(db, snap["term"])
        plan = cp.plan_publication(db, validate({k: v for k, v in snap.items() if k != "_n"}))
        assert (len(plan.new), len(plan.changed), len(plan.inactivated)) == (0, 0, 0)
        assert len(plan.unchanged) == 3 and not plan.has_changes
        # No confirmation is even asked for.
        assert publish(db, path) == 0
        assert "Nothing to publish" in capsys.readouterr().out
        assert catalog_state(db, snap["term"]) == before
        assert db.query(CatalogPublication).join(Term).filter(Term.code == snap["term"]).count() == 1


@pytest.mark.parametrize("dry_run,reply", [(True, None), (False, "no"), (False, "")])
def test_no_writes_without_confirmation(tmp_path, snap, dry_run, reply):
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        replies = () if reply is None else (reply,)
        publish(db, path, *replies, dry_run=dry_run)
    with TestingSessionLocal() as db:
        assert db.query(Term).filter(Term.code == snap["term"]).first() is None
        assert db.query(Subject).filter(Subject.catalog_code.like(f"MATFIS{snap['_n']}%")).count() == 0


def test_refuses_without_a_terminal(tmp_path, snap, monkeypatch):
    path = write(tmp_path, snap)
    monkeypatch.setattr("sys.stdin.isatty", lambda: False)
    with TestingSessionLocal() as db, pytest.raises(cp.PublishError, match="no terminal"):
        cp.publish(db, path, dry_run=False)


def test_refuses_invalid_snapshot(tmp_path, snap):
    snap["areas"][0]["status"] = "failed"
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db, pytest.raises(cp.PublishError, match="refused"):
        publish(db, path, "publish")


def test_existing_groups_keep_ids_and_accented_names(tmp_path, snap):
    n = snap["_n"]
    with TestingSessionLocal() as db:
        manual = add_manual_course(db, snap["term"], 1001, "Cálculo Diferencial", f"Ana María Pérez Gómez {n}")
        manual_id, subject_id, teacher_id = manual.id, manual.subject_id, manual.teacher_id
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        publish(db, path, "publish")
        course = db.get(Course, manual_id)
        assert course.code == 1001 and course.is_active
        # The manual subject is reconciled, keeping its accented spelling.
        assert course.subject_id == subject_id
        assert course.subject_ref.catalog_code == f"MATFIS{n}EI21302"
        assert course.subject == course.subject_ref.name == "Cálculo Diferencial"
        # The teacher matched ignoring case and accents: no duplicate.
        assert course.teacher_id == teacher_id
        assert db.query(Teacher).filter(Teacher.full_name == f"ANA MARIA PEREZ GOMEZ {n}").count() == 0
        # SIGA data replaced the weekly pattern.
        assert sorted(s.day for s in course.schedules) == ["Monday", "Wednesday"]
        lab = db.query(Course).filter(Course.term_id == course.term_id, Course.code == 1002).one()
        assert lab.subject_id == subject_id


def test_subject_with_different_name_takes_siga_text(tmp_path, snap):
    with TestingSessionLocal() as db:
        manual = add_manual_course(db, snap["term"], 1003, "Física I", f"Otro {snap['_n']}")
        manual_id, old_subject = manual.id, manual.subject_id
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        publish(db, path, "publish")
        course = db.get(Course, manual_id)
        assert course.subject == "Fisica mecanica"
        assert course.subject_id != old_subject  # names differ: not reconciled
        assert course.teacher_id is None


def test_withdrawn_group_becomes_inactive_and_keeps_comments(tmp_path, snap):
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        publish(db, path, "publish")
        term = db.query(Term).filter(Term.code == snap["term"]).one()
        fis = db.query(Course).filter(Course.term_id == term.id, Course.code == 1003).one()
        profile = Profile(name="P", email=f"p{snap['_n']}@example.com", role=UserRole.viewer)
        profile.set_password("Secret123!")
        db.add(profile)
        db.flush()
        db.add(Comment(content="good", profile_id=profile.id, course_id=fis.id))
        db.commit()
        fis_id = fis.id

    newer = copy.deepcopy(snap)
    newer["groups"] = [g for g in newer["groups"] if g["class_number"] != 1003]
    newer["blocks"] = [b for b in newer["blocks"] if b["class_number"] != 1003]
    newer["areas"][0]["reported_count"] = 2
    path2 = write(tmp_path, newer, "newer.json")
    with TestingSessionLocal() as db:
        # 1 of 3 active groups (33 %) disappears: a second confirmation is needed.
        assert publish(db, path2, "publish", "no") == 1
        assert db.get(Course, fis_id).is_active is True
        assert publish(db, path2, "publish", "drop 1") == 0
    with TestingSessionLocal() as db:
        fis = db.get(Course, fis_id)
        assert fis.is_active is False and len(fis.schedules) == 2
        assert db.query(Comment).filter(Comment.course_id == fis_id).count() == 1


def test_failure_in_the_middle_writes_nothing(tmp_path, snap, monkeypatch):
    n = snap["_n"]
    with TestingSessionLocal() as db:
        manual = add_manual_course(db, snap["term"], 1001, "Cálculo Diferencial", f"Ana {n}")
        before = catalog_state(db, snap["term"])
    real = cp._build_blocks
    calls = itertools.count()

    def flaky(blocks, teacher):
        if next(calls) == 2:
            raise RuntimeError("connection lost")
        return real(blocks, teacher)

    monkeypatch.setattr(cp, "_build_blocks", flaky)
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        with pytest.raises(RuntimeError):
            publish(db, path, "publish")
    with TestingSessionLocal() as db:
        assert catalog_state(db, snap["term"]) == before
        assert db.query(CatalogPublication).filter(CatalogPublication.term_id == manual.term_id).count() == 0
        assert db.query(Subject).filter(Subject.catalog_code.like(f"MATFIS{n}%")).count() == 0


def test_revert_restores_previous_catalog(tmp_path, snap):
    n = snap["_n"]
    with TestingSessionLocal() as db:
        add_manual_course(db, snap["term"], 1001, "Cálculo Diferencial", f"Ana María Pérez Gómez {n}")
        add_manual_course(db, snap["term"], 777, "Historia", f"Beto {n}", day="Thursday")
        original = catalog_state(db, snap["term"])
        teachers_before = db.query(Teacher).count()
        subjects_before = db.query(Subject).count()

    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        # 777 disappears: 1 of 2 active groups, so the drop confirmation is needed too.
        publish(db, path, "publish", "drop 1")
        assert catalog_state(db, snap["term"]) != original
    with TestingSessionLocal() as db:
        assert cp.revert(db, snap["term"], confirm=answers("revert")) == 0
    with TestingSessionLocal() as db:
        assert catalog_state(db, snap["term"]) == original
        assert db.query(Teacher).count() == teachers_before
        assert db.query(Subject).count() == subjects_before
        run = db.query(CatalogPublication).join(Term).filter(Term.code == snap["term"]).one()
        assert run.reverted_at is not None
        with pytest.raises(cp.PublishError, match="no live publication"):
            cp.revert(db, snap["term"], confirm=answers("revert"))


def test_revert_undoes_only_the_last_publication(tmp_path, snap):
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        publish(db, path, "publish")
        after_first = catalog_state(db, snap["term"])
    newer = copy.deepcopy(snap)
    newer["groups"][1]["status"] = "Abierta"
    newer["blocks"][2]["location"] = "LAB 9"
    with TestingSessionLocal() as db:
        publish(db, write(tmp_path, newer, "newer.json"), "publish")
        assert catalog_state(db, snap["term"]) != after_first
        cp.revert(db, snap["term"], confirm=answers("revert"))
    with TestingSessionLocal() as db:
        assert catalog_state(db, snap["term"]) == after_first


def test_revert_keeps_commented_new_groups_inactive(tmp_path, snap):
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        publish(db, path, "publish")
        term = db.query(Term).filter(Term.code == snap["term"]).one()
        calc = db.query(Course).filter(Course.term_id == term.id, Course.code == 1001).one()
        profile = Profile(name="P", email=f"q{snap['_n']}@example.com", role=UserRole.viewer)
        profile.set_password("Secret123!")
        db.add(profile)
        db.flush()
        db.add(Comment(content="hi", profile_id=profile.id, course_id=calc.id))
        db.commit()
        calc_id, term_id = calc.id, term.id
        cp.revert(db, snap["term"], confirm=answers("revert"))
    with TestingSessionLocal() as db:
        remaining = db.query(Course).filter(Course.term_id == term_id).all()
        assert [(c.id, c.is_active) for c in remaining] == [(calc_id, False)]


def test_revert_declined_changes_nothing(tmp_path, snap):
    path = write(tmp_path, snap)
    with TestingSessionLocal() as db:
        publish(db, path, "publish")
        before = catalog_state(db, snap["term"])
        assert cp.revert(db, snap["term"], confirm=answers("nope")) == 1
    with TestingSessionLocal() as db:
        assert catalog_state(db, snap["term"]) == before


# --- Subject details (openspec add-course-metadata, task 2.2) ---------------

def _subject(db, snap, number):
    return db.query(Subject).filter(Subject.catalog_code == f"MATFIS{snap['_n']}{number}").one()


def test_first_publication_stores_details(tmp_path, snap):
    with TestingSessionLocal() as db:
        publish(db, write(tmp_path, snap), "publish")
        fis = _subject(db, snap, "EI21401")
        assert fis.area_code == f"MATFIS{snap['_n']}" and fis.area_name == "Mathematics and Physics"
        assert fis.credits == 3 and fis.attributes == ["Basic sciences", "Laboratory"]
        assert fis.description_source == "catalog"
        assert fis.prerequisites == "REQUIRES: CALCULO DIFERENCIAL"
        assert fis.prerequisite_codes == [f"MATFIS{snap['_n']}EI21302"]
        calc = _subject(db, snap, "EI21302")
        assert calc.prerequisites is None and calc.prerequisite_codes is None


def test_republication_keeps_manual_description(tmp_path, snap):
    with TestingSessionLocal() as db:
        publish(db, write(tmp_path, snap), "publish")
        fis = _subject(db, snap, "EI21401")
        fis.description, fis.description_source = "Curated by a creator.", "manual"
        db.commit()
        snap["subjects"][1]["description"] = "New catalog text."
        snap["subjects"][1]["credits"] = 4
        publish(db, write(tmp_path, snap, "v2.json"), "publish")
        db.refresh(fis)
        assert fis.description == "Curated by a creator." and fis.description_source == "manual"
        assert fis.credits == 4  # catalog values still update


def test_omitted_details_keep_stored_values(tmp_path, snap):
    with TestingSessionLocal() as db:
        publish(db, write(tmp_path, snap), "publish")
        snap["subjects"] = [{"area": snap["subjects"][1]["area"], "catalog_number": "EI21401", "credits": 2}]
        publish(db, write(tmp_path, snap, "v2.json"), "publish")
        fis = _subject(db, snap, "EI21401")
        assert fis.credits == 2
        assert fis.description == "Kinematics, dynamics, work and energy."
        assert fis.attributes == ["Basic sciences", "Laboratory"]
        assert _subject(db, snap, "EI21302").credits == 3


def test_details_only_change_is_published_and_reverted(tmp_path, snap):
    with TestingSessionLocal() as db:
        publish(db, write(tmp_path, snap), "publish")
        snap["subjects"][0]["credits"] = 5
        snap["subjects"][0]["attributes"] = ["Elective"]
        path = write(tmp_path, snap, "v2.json")
        plan = cp.plan_publication(db, cp.load_snapshot(path)[0])
        assert plan.has_changes and plan.counts()["updated_subjects"] == 1 and not plan.changed
        publish(db, path, "publish")
        calc = _subject(db, snap, "EI21302")
        assert calc.credits == 5 and calc.attributes == ["Elective"]
        assert cp.revert(db, snap["term"], confirm=answers("revert")) == 0
        db.refresh(calc)
        assert calc.credits == 3 and calc.attributes == ["Basic sciences"]


def test_snapshot_merges_same_name_across_catalog_codes_and_normalizes_casing(tmp_path, snap):
    from app.models.subject import SubjectCatalogCode
    n = snap["_n"]
    snap["areas"].append({"code": f"ADM{n}", "name": "Admin", "status": "done", "reported_count": 1, "parsed_count": 1, "error": None})
    snap["groups"].append({"class_number": 1004, "area": f"ADM{n}", "catalog_number": "9901", "name": "  calcULO   diferencial ", "section": "1-LEC", "component": "LEC", "status": "Abierta"})
    snap["blocks"].append({"class_number": 1004, "position": 1, "day": "Tuesday", "start_time": "10:00", "end_time": "12:00", "start_date": "2027-01-25", "end_date": "2027-05-29", "location": "AULA 200", "instructors": []})
    snap["areas"][0]["reported_count"] = 3
    with TestingSessionLocal() as db:
        publish(db, write(tmp_path, snap, "merged.json"), "publish")
        term = db.query(Term).filter(Term.code == snap["term"]).one()
        c1001 = db.query(Course).filter(Course.term_id == term.id, Course.code == 1001).one()
        c1004 = db.query(Course).filter(Course.term_id == term.id, Course.code == 1004).one()
        assert c1001.subject_id == c1004.subject_id
        assert c1001.subject_ref.name == "Calculo diferencial"
        aliases = {a.catalog_code for a in db.query(SubjectCatalogCode).filter(SubjectCatalogCode.subject_id == c1001.subject_id)}
        assert aliases == {f"MATFIS{n}EI21302", f"ADM{n}9901"}
