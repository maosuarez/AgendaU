"""Academic term (e.g. 2027-1). At most one term is active at a time."""
from sqlalchemy import Boolean, Column, Integer, String, false
from sqlalchemy.orm import relationship

from app.database import Base


class Term(Base):
    __tablename__ = "terms"

    id = Column(Integer, primary_key=True, index=True)
    # Human code such as "2027-1"; unique.
    code = Column(String(20), nullable=False, unique=True)
    name = Column(String(100), nullable=True)
    is_active = Column(Boolean, nullable=False, default=False, server_default=false())

    courses = relationship("Course", back_populates="term")
