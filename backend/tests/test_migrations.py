# tests/test_migrations.py
"""Alembic revisions of the term-aware catalog (add-term-aware-catalog).

Runs real migrations against throwaway SQLite files: an empty database
upgraded to head must match the models, and a database shaped like
production must keep its ids, comments and counts through the backfill.
"""
import os

import pytest
from sqlalchemy import create_engine, text

import tests.test_database  # noqa: F401  (sets ENV=test before app imports)

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext

from app.database import Base
import app.models  # noqa: F401

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRE_TERM_REVISION = "3c1e9a7d2b4f"
HEAD = "c8f1a3b94d12"


@pytest.fixture
def sqlite_url(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'migrate.db'}"
    monkeypatch.setenv("MIGRATION_DATABASE_URL", url)
    return url


def _config() -> Config:
    cfg = Config(os.path.join(BACKEND_DIR, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(BACKEND_DIR, "alembic"))
    # env.py reconfigures logging from the ini file; keep pytest's logging.
    cfg.attributes["configure_logger"] = False
    return cfg


def test_empty_database_upgrades_to_models(sqlite_url):
    command.upgrade(_config(), "head")
    engine = create_engine(sqlite_url)
    with engine.connect() as conn:
        ctx = MigrationContext.configure(conn, opts={"compare_type": True})
        diff = compare_metadata(ctx, Base.metadata)
    engine.dispose()
    assert diff == [], diff


def _seed_production_shape(engine):
    """Courses with Spanish days, a shared teacher, a comment and a saved schedule."""
    with engine.begin() as conn:
        conn.execute(text(
            "INSERT INTO profiles (id, name, email, password_hash, role) "
            "VALUES (1, 'A', 'a@example.com', 'x', 'viewer')"
        ))
        conn.execute(text("INSERT INTO teachers (id, full_name) VALUES (7, 'Ana Pérez'), (8, 'Luis Gómez')"))
        conn.execute(text(
            "INSERT INTO courses (id, subject, code, teacher_id) VALUES "
            "(11, 'Cálculo Vectorial', 5055, 7), (12, 'Cálculo Vectorial', 5058, 8), "
            "(13, 'Bases de Datos', 6580, NULL)"
        ))
        conn.execute(text(
            "INSERT INTO course_schedules (id, day, start_time, end_time, course_id) VALUES "
            "(21, 'Martes', '14:00:00', '16:00:00', 11), (22, 'Miércoles', '07:00:00', '09:00:00', 11), "
            "(23, 'Thursday', '07:00:00', '09:00:00', 12), (24, 'Viernes', '09:00:00', '11:00:00', 13)"
        ))
        conn.execute(text(
            "INSERT INTO comments (id, content, course_id, profile_id) VALUES (31, 'Buen curso', 11, 1)"
        ))


def test_backfill_preserves_data(sqlite_url):
    cfg = _config()
    command.upgrade(cfg, PRE_TERM_REVISION)
    engine = create_engine(sqlite_url)
    try:
        _seed_production_shape(engine)
        command.upgrade(cfg, "head")
        with engine.connect() as conn:
            q = lambda sql: conn.execute(text(sql)).fetchall()  # noqa: E731
            assert q("SELECT code, is_active FROM terms") == [("2027-1", 1)]
            assert q("SELECT id FROM courses ORDER BY id") == [(11,), (12,), (13,)]
            assert q("SELECT COUNT(*) FROM courses WHERE term_id IS NULL OR subject_id IS NULL") == [(0,)]
            assert q("SELECT name FROM subjects ORDER BY name") == [("Bases de Datos",), ("Cálculo Vectorial",)]
            assert q("SELECT course_id FROM comments WHERE id = 31") == [(11,)]
            assert q("SELECT id, day FROM course_schedules ORDER BY id") == [
                (21, "Tuesday"), (22, "Wednesday"), (23, "Thursday"), (24, "Friday"),
            ]
            # Course 13 has no teacher, so its block gets no instructor row.
            assert q("SELECT schedule_id, teacher_id, position FROM schedule_instructors ORDER BY schedule_id") == [
                (21, 7, 0), (22, 7, 0), (23, 8, 0),
            ]
            # Code is now unique per term only.
            conn.execute(text("INSERT INTO terms (code, is_active) VALUES ('2027-2', 0)"))
            conn.execute(text(
                "INSERT INTO courses (subject, code, term_id, subject_id, is_active) "
                "SELECT 'Bases de Datos', 6580, t.id, 1, 1 FROM terms t WHERE t.code = '2027-2'"
            ))
            with pytest.raises(Exception):
                conn.execute(text(
                    "INSERT INTO courses (subject, code, term_id, subject_id, is_active) "
                    "SELECT 'Bases de Datos', 6580, t.id, 1, 1 FROM terms t WHERE t.code = '2027-2'"
                ))
            conn.commit()
    finally:
        engine.dispose()


def test_downgrade_refuses_with_several_terms(sqlite_url):
    cfg = _config()
    command.upgrade(cfg, "head")
    engine = create_engine(sqlite_url)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO terms (code, is_active) VALUES ('2027-2', 0)"))
    engine.dispose()
    with pytest.raises(RuntimeError, match="more than one academic term"):
        command.downgrade(cfg, PRE_TERM_REVISION)


def test_downgrade_round_trip_with_one_term(sqlite_url):
    cfg = _config()
    command.upgrade(cfg, "head")
    command.downgrade(cfg, PRE_TERM_REVISION)
    command.upgrade(cfg, "head")


# ---- app.db_upgrade: migrate-or-stamp used by entrypoint.sh / ENV=local ----

from app.db_upgrade import revision_to_stamp, upgrade_database  # noqa: E402


def test_revision_to_stamp():
    assert revision_to_stamp(set()) is None
    assert revision_to_stamp({"courses", "teachers"}) == "fbdfc6041a6d"
    assert revision_to_stamp({"courses", "auth_attempts"}) == PRE_TERM_REVISION
    assert revision_to_stamp({"courses", "auth_attempts", "terms"}) == "b8e5f3d02c41"


def test_upgrade_database_on_empty_database(sqlite_url):
    engine = create_engine(sqlite_url)
    upgrade_database(engine)
    with engine.connect() as conn:
        ctx = MigrationContext.configure(conn)
        assert ctx.get_current_revision() == HEAD
    engine.dispose()


def test_upgrade_database_on_unversioned_previous_schema(sqlite_url):
    """A local volume created by the previous version (create_all, no alembic_version)."""
    command.upgrade(_config(), PRE_TERM_REVISION)
    engine = create_engine(sqlite_url)
    _seed_production_shape(engine)
    with engine.begin() as conn:
        conn.execute(text("DROP TABLE alembic_version"))
    upgrade_database(engine)
    with engine.connect() as conn:
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == HEAD
        assert conn.execute(text("SELECT COUNT(*) FROM courses WHERE term_id IS NOT NULL")).scalar() == 3
        assert conn.execute(text("SELECT course_id FROM comments WHERE id = 31")).scalar() == 11
    engine.dispose()


def test_block_dates_downgrade_refuses_with_unscheduled_blocks(sqlite_url):
    cfg = _config()
    command.upgrade(cfg, "head")
    engine = create_engine(sqlite_url)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO teachers (id, full_name) VALUES (1, 'A')"))
        conn.execute(text(
            "INSERT INTO courses (id, subject, code, teacher_id, term_id, subject_id, is_active) "
            "VALUES (1, 'S', 1234, 1, (SELECT id FROM terms), 1, 1)"
        ))
        conn.execute(text("INSERT INTO subjects (id, name, normalized_name) VALUES (1, 'S', 's')"))
        conn.execute(text("INSERT INTO course_schedules (course_id, day) VALUES (1, NULL)"))
    engine.dispose()
    with pytest.raises(RuntimeError, match="no day or time"):
        command.downgrade(cfg, "b8e5f3d02c41")


def test_subject_metadata_round_trip(sqlite_url):
    """add-course-metadata: upgrade adds the columns and table; downgrade removes them, keeping subjects."""
    cfg = _config()
    command.upgrade(cfg, "d4b7e1f90a52")
    engine = create_engine(sqlite_url)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO subjects (id, catalog_code, name) VALUES (5, 'MAT1', 'Cálculo')"))
    command.upgrade(cfg, "e5c2a8f41d63")
    with engine.begin() as conn:
        conn.execute(text("UPDATE subjects SET credits = 3, area_code = 'MAT' WHERE id = 5"))
        conn.execute(text("INSERT INTO subject_keywords (subject_id, keyword, source) VALUES (5, 'limits', 'manual')"))
    command.downgrade(cfg, "d4b7e1f90a52")
    with engine.connect() as conn:
        assert conn.execute(text("SELECT name FROM subjects WHERE id = 5")).scalar() == "Cálculo"
        tables = {r[0] for r in conn.execute(text("SELECT name FROM sqlite_master WHERE type = 'table'"))}
        cols = {r[1] for r in conn.execute(text("PRAGMA table_info(subjects)"))}
    engine.dispose()
    assert "subject_keywords" not in tables and "credits" not in cols


def test_programs_round_trip(sqlite_url):
    """add-elective-explorer: the program tables come and go cleanly."""
    cfg = _config()
    command.upgrade(cfg, "f6d3b9a52e74")
    command.downgrade(cfg, "e5c2a8f41d63")
    engine = create_engine(sqlite_url)
    with engine.connect() as conn:
        tables = {r[0] for r in conn.execute(text("SELECT name FROM sqlite_master WHERE type = 'table'"))}
    engine.dispose()
    assert not {"programs", "program_electives"} & tables


def test_curricula_round_trip(sqlite_url):
    """add-curricula: the study plan tables come and go cleanly."""
    cfg = _config()
    command.upgrade(cfg, "a1c4e7f20b85")
    engine = create_engine(sqlite_url)
    with engine.connect() as conn:
        tables = {r[0] for r in conn.execute(text("SELECT name FROM sqlite_master WHERE type = 'table'"))}
    assert {"curricula", "curriculum_semesters", "curriculum_items"} <= tables
    command.downgrade(cfg, "f6d3b9a52e74")
    with engine.connect() as conn:
        tables = {r[0] for r in conn.execute(text("SELECT name FROM sqlite_master WHERE type = 'table'"))}
    engine.dispose()
    assert not {"curricula", "curriculum_semesters", "curriculum_items"} & tables


def test_deduplicate_subjects_migration(sqlite_url):
    """Duplicate subjects (different codes or casing) merge into one canonical subject with code aliases."""
    cfg = _config()
    command.upgrade(cfg, "b7d2e9f41c06")
    engine = create_engine(sqlite_url)
    with engine.begin() as conn:
        term_id = conn.execute(text("SELECT id FROM terms LIMIT 1")).scalar()
        conn.execute(text(
            "INSERT INTO subjects (id, catalog_code, name, credits) VALUES "
            "(10, 'SIS100', 'BASE DE DATOS', NULL), "
            "(11, 'ADM200', 'Base de datos', 3), "
            "(12, 'MAT100', 'CALCULO I', 3)"
        ))
        conn.execute(text(
            "INSERT INTO subject_keywords (subject_id, keyword, source) VALUES "
            "(10, 'sql', 'manual'), (11, 'SQL', 'suggested'), (11, 'modelado', 'manual')"
        ))
        conn.execute(text(
            "INSERT INTO courses (id, subject, code, term_id, subject_id, is_active) VALUES "
            f"(1, 'BASE DE DATOS', 1001, {term_id}, 10, 1), "
            f"(2, 'Base de datos', 1002, {term_id}, 11, 1), "
            f"(3, 'CALCULO I', 1003, {term_id}, 12, 1)"
        ))
    command.upgrade(cfg, "head")
    with engine.connect() as conn:
        subs = conn.execute(text("SELECT id, name, normalized_name, catalog_code, credits FROM subjects ORDER BY id")).fetchall()
        assert subs == [
            (11, "Base de datos", "base de datos", "ADM200", 3),
            (12, "Calculo I", "calculo i", "MAT100", 3),
        ]
        aliases = conn.execute(text("SELECT subject_id, catalog_code FROM subject_catalog_codes ORDER BY catalog_code")).fetchall()
        assert aliases == [(11, "ADM200"), (12, "MAT100"), (11, "SIS100")]
        courses = conn.execute(text("SELECT id, subject, subject_id FROM courses ORDER BY id")).fetchall()
        assert courses == [
            (1, "Base de datos", 11),
            (2, "Base de datos", 11),
            (3, "Calculo I", 12),
        ]
        kws = conn.execute(text("SELECT subject_id, keyword FROM subject_keywords ORDER BY id")).fetchall()
        assert len(kws) == 2 and all(sid == 11 for sid, _ in kws)
    engine.dispose()
