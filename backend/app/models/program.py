"""Academic programs and their curated elective lists (openspec add-elective-explorer).

A creator imports each program from a file (see ``app/schemas/program.py``);
importing again replaces the list. Codes are subject catalog codes; only codes
known to the catalog at import time are stored. No student data lives here.
"""
from sqlalchemy import JSON, Column, DateTime, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import relationship

from app.database import Base


class Program(Base):
    __tablename__ = "programs"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(40), nullable=False, unique=True)
    name = Column(String(200), nullable=False)
    version = Column(String(40), nullable=True)
    # [{"name": "Electives", "required_credits": 12}, ...] in file order
    categories = Column(JSON, nullable=False)
    imported_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())

    electives = relationship(
        "ProgramElective", back_populates="program", cascade="all, delete-orphan", order_by="ProgramElective.id",
    )


class ProgramElective(Base):
    """A subject (by catalog code) that counts in one category of a program."""
    __tablename__ = "program_electives"

    id = Column(Integer, primary_key=True, index=True)
    program_id = Column(
        Integer, ForeignKey("programs.id", name="fk_program_electives_program_id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    category = Column(String(100), nullable=False)
    catalog_code = Column(String(40), nullable=False)

    __table_args__ = (UniqueConstraint("program_id", "category", "catalog_code", name="uq_program_elective"),)

    program = relationship("Program", back_populates="electives")
