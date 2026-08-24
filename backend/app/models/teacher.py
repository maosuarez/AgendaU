
# Import necessary SQLAlchemy classes and functions
from sqlalchemy import Column, Integer, String
from sqlalchemy.orm import relationship
from app.database import Base  # Base class for models

# Model representing teachers in the database
class Teacher(Base):
    __tablename__ = "teachers"  # Table name in the database

    # 'id' column: primary key, integer type, indexed for fast lookups
    id = Column(Integer, primary_key=True, index=True)

    # 'full_name' column: teacher full name, string type, maximum 200 characters, cannot be null
    full_name = Column(String(200), nullable=False)

    # ORM relationship with Course model
    # back_populates indicates Course has a 'teacher' attribute completing bidirectional relationship
    courses = relationship("Course", back_populates="teacher")
