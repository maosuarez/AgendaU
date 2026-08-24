
# Import necessary SQLAlchemy classes and functions
from sqlalchemy import Column, Integer, String, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from app.database import Base  # Base class for models

# Model representing courses in the database
class Course(Base):
    __tablename__ = "courses"  # Table name in the database

    # 'id' column: primary key, integer type, indexed for fast lookups
    id = Column(Integer, primary_key=True, index=True)

    # 'subject' column: course subject/name, string type, maximum 50 characters, cannot be null
    subject = Column(String(50), nullable=False)

    # 'code' column: unique course code, integer type, cannot be null
    code = Column(Integer, nullable=False)

    # 'teacher_id' column: foreign key referencing the 'teachers' table
    teacher_id = Column(Integer, ForeignKey("teachers.id"))

    # Unique constraint for 'code' field (cannot be repeated in table)
    __table_args__ = (
        UniqueConstraint('code', name='uq_course_code'),
    )

    # ORM relationship with Teacher model
    # back_populates indicates Teacher has a 'courses' attribute completing bidirectional relationship
    teacher = relationship("Teacher", back_populates="courses")

    # ORM relationship with CourseSchedule model
    # cascade="all, delete-orphan" ensures deleting a course also deletes associated schedules
    schedules = relationship(
        "CourseSchedule",
        back_populates="course",
        cascade="all, delete-orphan"
    )

