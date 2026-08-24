
# Import necessary SQLAlchemy classes and functions
from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, func
from sqlalchemy.orm import relationship
from app.database import Base  # Base is the declarative class for models

# Define Comment model representing the "comments" table
class Comment(Base):
    __tablename__ = "comments"  # Table name in the database

    # 'id' column: primary key, integer type, indexed for fast lookups
    id = Column(Integer, primary_key=True, index=True)

    # 'content' column: comment text, maximum 500 characters, cannot be null
    content = Column(String(500), nullable=False)

    # 'profile_id' column: foreign key referencing the 'profiles' table
    # Mandatory, each comment must be associated with a profile
    profile_id = Column(Integer, ForeignKey("profiles.id"), nullable=False)

    # 'course_id' column: foreign key referencing the 'courses' table
    # Optional, the comment may not be associated with a course
    course_id = Column(Integer, ForeignKey("courses.id"), nullable=True)

    # 'created_at' column: date and time of comment creation
    # Includes time zone and is automatically assigned using server's NOW() function
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # ORM relationship with Profile model
    # back_populates indicates that Profile has a 'comments' attribute completing the bidirectional relationship
    profile = relationship("Profile", back_populates="comments")
