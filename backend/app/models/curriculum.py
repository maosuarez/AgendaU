"""Study plans (pensums) per program and plan version (openspec add-curricula).

A creator or operator imports each plan from a file (see ``app/schemas/curriculum.py``);
importing the same program code and version again replaces the plan. No student
data lives here.
"""
from sqlalchemy import JSON, Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import relationship

from app.database import Base

KIND_SUBJECT = "subject"    # a required subject
KIND_ELECTIVE = "elective"  # a slot filled with any elective
KIND_EMPHASIS = "emphasis"  # a slot filled with a subject of the chosen emphasis
ITEM_KINDS = (KIND_SUBJECT, KIND_ELECTIVE, KIND_EMPHASIS)


class Curriculum(Base):
    __tablename__ = "curricula"

    id = Column(Integer, primary_key=True, index=True)
    program_code = Column(String(40), nullable=False)
    program_name = Column(String(200), nullable=False)
    version = Column(String(40), nullable=False)          # e.g. "2025-1"
    effective_from = Column(String(40), nullable=True)    # first term it applies to, as printed
    total_credits = Column(Integer, nullable=True)        # as declared by the document
    notes = Column(Text, nullable=True)
    imported_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (UniqueConstraint("program_code", "version", name="uq_curriculum_program_version"),)

    semesters = relationship(
        "CurriculumSemester", back_populates="curriculum", cascade="all, delete-orphan",
        order_by="CurriculumSemester.number",
    )


class CurriculumSemester(Base):
    __tablename__ = "curriculum_semesters"

    id = Column(Integer, primary_key=True, index=True)
    curriculum_id = Column(
        Integer, ForeignKey("curricula.id", name="fk_curriculum_semesters_curriculum_id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    number = Column(Integer, nullable=False)
    # Most credits that may be combined in this semester.
    credit_limit = Column(Integer, nullable=False)

    __table_args__ = (UniqueConstraint("curriculum_id", "number", name="uq_curriculum_semester"),)

    curriculum = relationship("Curriculum", back_populates="semesters")
    items = relationship(
        "CurriculumItem", back_populates="semester", cascade="all, delete-orphan",
        order_by="CurriculumItem.position",
    )


class CurriculumItem(Base):
    """A subject or slot of a semester, with its own credits."""
    __tablename__ = "curriculum_items"

    id = Column(Integer, primary_key=True, index=True)
    semester_id = Column(
        Integer, ForeignKey("curriculum_semesters.id", name="fk_curriculum_items_semester_id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    position = Column(Integer, nullable=False)
    name = Column(String(200), nullable=False)
    kind = Column(String(10), nullable=False)
    credits = Column(Integer, nullable=False)
    category = Column(String(60), nullable=True)
    # Catalog code of the matched subject; NULL when unmatched or a slot.
    catalog_code = Column(String(40), nullable=True)
    requirement_text = Column(Text, nullable=True)
    # Ids of items of the same plan (written by the import, deleted with the plan).
    prerequisite_ids = Column(JSON, nullable=False, default=list)
    corequisite_ids = Column(JSON, nullable=False, default=list)

    semester = relationship("CurriculumSemester", back_populates="items")
