"""Record of one catalog snapshot publication (openspec add-siga-ingestion).

Stores what the publication created and the previous state of everything it
changed, so ``python -m app.catalog_publish revert`` can undo it.
"""
from sqlalchemy import JSON, Column, DateTime, ForeignKey, Integer, String, func

from app.database import Base


class CatalogPublication(Base):
    __tablename__ = "catalog_publications"

    id = Column(Integer, primary_key=True, index=True)
    term_id = Column(Integer, ForeignKey("terms.id", name="fk_catalog_publications_term_id"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    source = Column(String(40), nullable=False)
    snapshot_sha256 = Column(String(64), nullable=False)
    extracted_at = Column(String(40), nullable=True)
    # {"new": n, "changed": n, "unchanged": n, "inactivated": n, ...}
    counts = Column(JSON, nullable=False)
    # Ids created and previous rows changed; see app.catalog_publish.
    previous_state = Column(JSON, nullable=False)
    reverted_at = Column(DateTime(timezone=True), nullable=True)
