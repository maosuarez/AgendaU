"""Load tests/fixtures/scheduling.py groups into the test database."""
from app.models import Course, CourseSchedule, Teacher, Term
from app.models.comment import Comment
from app.models.schedule_instructor import ScheduleInstructor
from app.models.subject import Subject
from tests.fixtures.scheduling import parse_hm


def wipe_catalog(db):
    db.query(Comment).delete()
    db.query(ScheduleInstructor).delete()
    db.query(CourseSchedule).delete()
    db.query(Course).delete()
    db.query(Subject).delete()
    db.query(Term).delete()
    db.query(Teacher).delete()
    db.commit()


def load_groups(db, groups, term_code="2027-1"):
    term = db.query(Term).filter_by(code=term_code).first()
    if term is None:
        term = Term(code=term_code, is_active=True)
        db.add(term)
        db.flush()
    teachers = {t.full_name: t for t in db.query(Teacher)}

    def teacher(name):
        if name not in teachers:
            teachers[name] = Teacher(full_name=name)
            db.add(teachers[name])
            db.flush()
        return teachers[name]

    for subject, code, component, instructors, blocks in groups:
        primary = teacher(instructors[0]) if instructors else None
        course = Course(subject=subject, code=code, component=component, section=f"1-{component}",
                        teacher_id=primary.id if primary else None, term=term)
        for day, start, end, start_date, end_date, location in blocks:
            block = CourseSchedule(day=day, start_time=parse_hm(start), end_time=parse_hm(end),
                                   location=location)
            if hasattr(CourseSchedule, "start_date"):
                block.start_date, block.end_date = start_date, end_date
            for pos, name in enumerate(instructors):
                block.instructors.append(ScheduleInstructor(teacher_id=teacher(name).id, position=pos))
            course.schedules.append(block)
        db.add(course)
    db.commit()
    return term
