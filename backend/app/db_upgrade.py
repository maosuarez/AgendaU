"""Bring a local database schema to the latest Alembic revision.

Used by ``entrypoint.sh`` (once, before workers start) and by ``main.py``
on ``ENV=local`` runs without Docker. ``create_all`` never adds columns to
existing tables, so local databases created by earlier versions would miss
new columns; migrations fix that.

- Empty database: upgrade from base.
- Tables but no ``alembic_version`` (created by ``create_all`` in earlier
  versions): stamp the revision those tables correspond to, then upgrade.
- Already versioned: upgrade (no-op at head).

Run manually with ``python -m app.db_upgrade``.
"""
from __future__ import annotations

import logging
import os

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect
from sqlalchemy.engine import Engine

logger = logging.getLogger(__name__)

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Revisions whose schema `create_all` could have produced before migrations
# ran locally, newest first, keyed by a table that revision introduced.
# (Since the term-aware catalog, local schemas are always versioned, so no
# newer entry is needed.)
_STAMP_BY_TABLE = (
    ("terms", "b8e5f3d02c41"),
    ("auth_attempts", "3c1e9a7d2b4f"),
    ("courses", "fbdfc6041a6d"),
)


def _config(connection) -> Config:
    cfg = Config(os.path.join(BACKEND_DIR, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(BACKEND_DIR, "alembic"))
    cfg.attributes["connection"] = connection
    cfg.attributes["configure_logger"] = False
    return cfg


def revision_to_stamp(tables: set[str]) -> str | None:
    """Revision matching an unversioned schema, or None for an empty database."""
    for table, revision in _STAMP_BY_TABLE:
        if table in tables:
            return revision
    return None


def upgrade_database(engine: Engine) -> None:
    with engine.begin() as connection:
        tables = set(inspect(connection).get_table_names())
        cfg = _config(connection)
        if "alembic_version" not in tables:
            revision = revision_to_stamp(tables)
            if revision is not None:
                logger.info("Unversioned schema found; stamping %s", revision)
                command.stamp(cfg, revision)
        command.upgrade(cfg, "head")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    from app.database import engine

    upgrade_database(engine)
