"""Shared fixtures for catalog publication tests."""
import pytest

from tests.test_database import TestingSessionLocal

from app.models.catalog_publication import CatalogPublication
from app.models.comment import Comment
from app.models.course import Course
from app.models.course_schedule import CourseSchedule
from app.models.profile import Profile
from app.models.program import Program, ProgramElective
from app.models.schedule_instructor import ScheduleInstructor
from app.models.subject import Subject, SubjectCatalogCode, SubjectKeyword
from app.models.teacher import Teacher
from app.models.term import Term

_TABLES = (ProgramElective, Program, Comment, ScheduleInstructor, CourseSchedule, Course, CatalogPublication, SubjectCatalogCode, SubjectKeyword, Subject, Teacher, Term, Profile)


@pytest.fixture(autouse=True)
def isolated_catalog():
    """Remove what each test creates, so other modules see the catalog unchanged.

    SQLite does not enforce foreign keys here, so blocks and instructors
    orphaned by other tests' deletes would attach to reused ids; drop them first.
    """
    with TestingSessionLocal() as db:
        db.query(CourseSchedule).filter(~CourseSchedule.course_id.in_(db.query(Course.id))).delete(
            synchronize_session=False)
        live = db.query(CourseSchedule.id)
        db.query(ScheduleInstructor).filter(~ScheduleInstructor.schedule_id.in_(live)).delete(
            synchronize_session=False)
        db.commit()
        marks = {m: db.query(m.id).order_by(m.id.desc()).limit(1).scalar() or 0 for m in _TABLES}
    yield
    with TestingSessionLocal() as db:
        for model in _TABLES:
            db.query(model).filter(model.id > marks[model]).delete(synchronize_session=False)
        db.commit()


