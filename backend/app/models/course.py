"""Course group: one offering (class number) of a subject within a term.

The table keeps its historical name ``courses`` and every existing id, so
comments and other references stay valid (see openspec change
add-term-aware-catalog, design decision 1).
"""
from sqlalchemy import Boolean, Column, ForeignKey, Integer, String, UniqueConstraint, true
from sqlalchemy.orm import relationship

from app.database import Base


class Course(Base):
    __tablename__ = "courses"

    id = Column(Integer, primary_key=True, index=True)

    # Denormalized subject name, kept so existing queries and responses work.
    subject = Column(String(255), nullable=False)

    # Class number; unique within a term (not globally).
    code = Column(Integer, nullable=False)

    # Primary instructor. Block-level instructors live in schedule_instructors.
    teacher_id = Column(Integer, ForeignKey("teachers.id"))

    term_id = Column(Integer, ForeignKey("terms.id", name="fk_courses_term_id"), nullable=False, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", name="fk_courses_subject_id"), nullable=False, index=True)
    section = Column(String(20), nullable=True)      # e.g. "1-LEC" as published
    component = Column(String(10), nullable=True)    # LEC, LAB, PRA, TAL, SEM
    status = Column(String(20), nullable=True)       # offering status, e.g. "Abierta"
    is_active = Column(Boolean, nullable=False, default=True, server_default=true())

    __table_args__ = (
        UniqueConstraint("term_id", "code", name="uq_course_term_code"),
    )

    teacher = relationship("Teacher", back_populates="courses")
    term = relationship("Term", back_populates="courses")
    subject_ref = relationship("Subject", back_populates="courses")
    schedules = relationship(
        "CourseSchedule",
        back_populates="course",
        cascade="all, delete-orphan",
    )
