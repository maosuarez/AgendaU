"""Subject (asignatura): the catalog entity that groups course groups."""
from sqlalchemy import Column, Integer, String
from sqlalchemy.orm import relationship

from app.database import Base


class Subject(Base):
    __tablename__ = "subjects"

    id = Column(Integer, primary_key=True, index=True)
    # SIGA subject area + catalog number, e.g. "MATFISEI21302". Unique when
    # present; subjects created from manual data have none until reconciled.
    catalog_code = Column(String(40), nullable=True, unique=True)
    # Names are not unique: several catalog codes share a name.
    name = Column(String(255), nullable=False)
    career = Column(String(20), nullable=True)

    courses = relationship("Course", back_populates="subject_ref")
