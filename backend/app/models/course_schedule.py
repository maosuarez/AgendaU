# Import necessary classes and functions
from sqlalchemy import Column, Date, Integer, String, ForeignKey, Time
from sqlalchemy.orm import relationship
from app.database import Base  # Base class for models

# Define CourseSchedule model representing the "course_schedules" table
class CourseSchedule(Base):
    __tablename__ = "course_schedules"  # Table name in the database

    # 'id' column: primary key, integer type, indexed for fast lookups
    id = Column(Integer, primary_key=True, index=True)

    # 'day' column: day of the week, string type, maximum 20 characters, cannot be null
    # Day, start and end are NULL for blocks published "to be determined".
    day = Column(String(20), nullable=True)

    # 'start_time' column: course start time, Time type, cannot be null
    start_time = Column(Time, nullable=True)  # Start time

    # 'end_time' column: course end time, Time type, cannot be null
    end_time = Column(Time, nullable=True)    # End time

    # Optional date range of the block; NULL means the whole term.
    start_date = Column(Date, nullable=True)
    end_date = Column(Date, nullable=True)

    # 'location' column: classroom or course location, optional
    location = Column(String(200), nullable=True)

    # 'course_id' column: foreign key referencing the 'courses' table
    course_id = Column(Integer, ForeignKey("courses.id"))

    # ORM relationship with Course model
    # back_populates indicates Course has a 'schedules' attribute completing bidirectional relationship
    course = relationship("Course", back_populates="schedules")

    # All instructors of this block, primary first.
    instructors = relationship(
        "ScheduleInstructor",
        back_populates="schedule",
        cascade="all, delete-orphan",
        order_by="ScheduleInstructor.position",
    )
