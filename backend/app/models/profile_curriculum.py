"""A user's chosen study plan and passed items (openspec add-profile-curriculum).

The plan is referenced by program code and version, not by ``curricula.id``:
re-importing a plan recreates its rows and the choice must survive that.
Passed items are stored by item key (see ``app/curricula.py::item_keys``).
``extra_subjects`` holds passed catalog subjects that are not plan items, each
optionally filling one elective/emphasis slot (openspec study-plan-admin-and-passed-subjects).
"""
from sqlalchemy import JSON, Column, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import relationship

from app.database import Base

PASSED_MAX = 400
EXTRA_MAX = 60


class ProfileCurriculum(Base):
    __tablename__ = "profile_curricula"

    profile_id = Column(
        Integer, ForeignKey("profiles.id", name="fk_profile_curricula_profile_id", ondelete="CASCADE"),
        primary_key=True,
    )
    program_code = Column(String(40), nullable=False)
    version = Column(String(40), nullable=False)
    passed_keys = Column(JSON, nullable=False, default=list)
    # [{"catalog_code": str, "name": str, "slot_key": str | None}]
    extra_subjects = Column(JSON, nullable=False, default=list, server_default="[]")
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())

    profile = relationship("Profile", back_populates="curriculum")
