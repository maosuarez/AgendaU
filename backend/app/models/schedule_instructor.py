"""Instructors of a schedule block (a block may have several)."""
from sqlalchemy import Column, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import relationship

from app.database import Base


class ScheduleInstructor(Base):
    __tablename__ = "schedule_instructors"

    id = Column(Integer, primary_key=True, index=True)
    schedule_id = Column(
        Integer, ForeignKey("course_schedules.id", ondelete="CASCADE"), nullable=False, index=True
    )
    teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False)
    # 0 = primary instructor; order as published.
    position = Column(Integer, nullable=False, default=0, server_default="0")

    __table_args__ = (
        UniqueConstraint("schedule_id", "teacher_id", name="uq_schedule_instructor"),
    )

    schedule = relationship("CourseSchedule", back_populates="instructors")
    teacher = relationship("Teacher")
