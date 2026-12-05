"""Subject (asignatura): the catalog entity that groups course groups."""
from sqlalchemy import JSON, Column, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship, validates

from app.database import Base
from app.text_search import subject_name_key

# Provenance of curated values (openspec add-course-metadata, decision 3).
SOURCE_CATALOG = "catalog"      # from a published snapshot
SOURCE_MANUAL = "manual"        # typed by a creator; publications never overwrite it
SOURCE_SUGGESTED = "suggested"  # imported from an offline suggestion file


class Subject(Base):
    __tablename__ = "subjects"

    id = Column(Integer, primary_key=True, index=True)
    # Primary catalog code when known; additional merged codes live in subject_catalog_codes.
    catalog_code = Column(String(40), nullable=True, unique=True)
    # Canonical display name; unique per normalized_name (case/accent/space-insensitive).
    name = Column(String(255), nullable=False)
    normalized_name = Column(String(255), nullable=False, unique=True, index=True)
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
    catalog_code_aliases = relationship(
        "SubjectCatalogCode",
        back_populates="subject",
        cascade="all, delete-orphan",
        order_by="SubjectCatalogCode.id",
    )

    @validates("name")
    def _set_normalized_name(self, key, value: str) -> str:
        self.normalized_name = subject_name_key(value or "")
        return value

    @property
    def all_catalog_codes(self) -> list[str]:
        codes = [row.catalog_code for row in (self.catalog_code_aliases or [])]
        if self.catalog_code and self.catalog_code not in codes:
            codes.insert(0, self.catalog_code)
        return codes


class SubjectCatalogCode(Base):
    """A catalog code mapped to a canonical Subject (supports multiple codes per name)."""
    __tablename__ = "subject_catalog_codes"

    id = Column(Integer, primary_key=True, index=True)
    subject_id = Column(
        Integer, ForeignKey("subjects.id", name="fk_subject_catalog_codes_subject_id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    catalog_code = Column(String(40), nullable=False, unique=True, index=True)

    subject = relationship("Subject", back_populates="catalog_code_aliases")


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
