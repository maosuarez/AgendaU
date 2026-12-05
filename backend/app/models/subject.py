"""Subject (asignatura): the catalog entity that groups course groups."""
from sqlalchemy import JSON, Column, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from app.database import Base

# Provenance of curated values (openspec add-course-metadata, decision 3).
SOURCE_CATALOG = "catalog"      # from a published snapshot
SOURCE_MANUAL = "manual"        # typed by a creator; publications never overwrite it
SOURCE_SUGGESTED = "suggested"  # imported from an offline suggestion file


class Subject(Base):
    __tablename__ = "subjects"

    id = Column(Integer, primary_key=True, index=True)
    # Subject area + catalog number, e.g. "MATFISEI21302". Unique when
    # present; subjects created from manual data have none until reconciled.
    catalog_code = Column(String(40), nullable=True, unique=True)
    # Names are not unique: several catalog codes share a name.
    name = Column(String(255), nullable=False)
    career = Column(String(20), nullable=True)

    # Descriptive data; NULL = unknown (openspec add-course-metadata).
    area_code = Column(String(20), nullable=True, index=True)
    area_name = Column(String(100), nullable=True)
    credits = Column(Integer, nullable=True)
    description = Column(Text, nullable=True)
    description_source = Column(String(10), nullable=True)
    attributes = Column(JSON, nullable=True)          # list of strings as received
    prerequisites = Column(Text, nullable=True)       # original text, informative only
    prerequisite_codes = Column(JSON, nullable=True)  # catalog codes the text names

    courses = relationship("Course", back_populates="subject_ref")
    keywords = relationship(
        "SubjectKeyword",
        back_populates="subject",
        cascade="all, delete-orphan",
        order_by="SubjectKeyword.id",
    )


class SubjectKeyword(Base):
    """A search keyword of a subject, with its source (manual or suggested)."""
    __tablename__ = "subject_keywords"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(
        Integer, ForeignKey("subjects.id", name="fk_subject_keywords_subject_id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    keyword = Column(String(50), nullable=False)
    source = Column(String(10), nullable=False)

    __table_args__ = (UniqueConstraint("subject_id", "keyword", name="uq_subject_keyword"),)

    subject = relationship("Subject", back_populates="keywords")
