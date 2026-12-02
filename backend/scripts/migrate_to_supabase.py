# NOTE: PyMySQL is not a project dependency (the app runs on Postgres/SQLite).
# This script reads from a MySQL source, so run it with PyMySQL added ad hoc:
#     uv run --with PyMySQL python scripts/migrate_to_supabase.py ...
"""One-off ETL: copy AgendaU's data from MySQL (source) to Supabase Postgres
(destination), preserving primary keys and translating `course_schedules.day`
from Spanish to English along the way.

Context (see openspec/changes/migrate-mysql-to-supabase/ for the full plan):

- The backend's engine-selection logic in `app/database.py` only builds ONE
  engine per process, chosen at import time from ENV/DB_ENGINE. This script
  needs BOTH a MySQL engine (source) and a Postgres engine (destination) at
  the same time, so it builds its own two engines directly instead of
  importing `app.database.engine`.
- It reuses the SQLAlchemy `Table` objects from `app.models` (via
  `Base.metadata`) for both sides -- same column definitions, different
  dialect. This keeps the script's notion of "the schema" in sync with the
  actual models without duplicating column lists here.
- Tables are copied in FK-safe order: profiles -> teachers -> courses ->
  course_schedules -> comments -> saved_schedules -> shared_schedules.
- `course_schedules.day` is translated Spanish -> English as part of this
  same pass (see `translate-site-to-english`'s design.md "Sequencing with
  migrate-mysql-to-supabase" note) so the data isn't written twice. Values
  already in English (e.g. if that change already ran against the MySQL
  source) pass through unchanged.
- Primary keys are preserved as-is on insert; Postgres SERIAL sequences are
  then advanced past the max copied id per table, so new rows created by the
  app after cutover don't collide with migrated ids.

Usage:
    cd backend
    SOURCE_DATABASE_URL="mysql+pymysql://user:pass@host:3306/dbname" \\
    DEST_DATABASE_URL="postgresql+psycopg://user:pass@host:5432/postgres" \\
    python scripts/migrate_to_supabase.py

    # Only re-run the row-count / spot-check verification, no copying:
    python scripts/migrate_to_supabase.py --verify-only

Environment variables:
    SOURCE_DATABASE_URL   Full SQLAlchemy URL for the source MySQL database.
                          Falls back to building one from the legacy
                          DB_USER/DB_PASS/DB_HOST/DB_PORT/DB_NAME vars (the
                          same vars app/database.py's `mysql` branch uses) if
                          not set.
    DEST_DATABASE_URL     Full SQLAlchemy URL for the destination Postgres
                          database. Falls back to MIGRATION_DATABASE_URL,
                          then DATABASE_URL. Use the **direct** connection
                          (port 5432), not the pooler (6543) -- see
                          design.md's "Connection target" decision; a bulk
                          load is exactly the kind of long-lived session that
                          doesn't play well with transaction-mode pooling.

This script has NOT been run against any real database as part of this
change -- there is no production data to move yet (pre-launch project). It
is written and manually verified against disposable local MySQL/Postgres
Docker containers so it is ready to use whenever real data exists.
"""

import argparse
import os
import sys

from dotenv import load_dotenv
from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import Engine

# Make `app.*` importable when run as `python scripts/migrate_to_supabase.py`
# from backend/.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

load_dotenv()

# app/database.py builds a real engine as an import-time side effect based on
# ENV/DB_ENGINE. This script builds its own source/destination engines below
# and never touches app.database.engine -- it only needs Base.metadata for
# the Table definitions. Force the harmless in-memory SQLite branch for this
# import so it never crashes/connects based on whatever DB_ENGINE happens to
# be set in the ambient environment.
os.environ["ENV"] = "test"
from app.database import Base  # noqa: E402
import app.models  # noqa: E402,F401 -- registers all tables on Base.metadata

# FK-safe copy order (parents before children).
TABLE_ORDER = [
    "profiles",
    "teachers",
    "courses",
    "course_schedules",
    "comments",
    "saved_schedules",
    "shared_schedules",
]

# Spanish (accent-free) -> English day names.
# See openspec/changes/translate-site-to-english/specs/localization-policy/spec.md
DAY_NAME_MAP = {
    "Lunes": "Monday",
    "Martes": "Tuesday",
    "Miercoles": "Wednesday",
    "Jueves": "Thursday",
    "Viernes": "Friday",
    "Sabado": "Saturday",
}


def _normalize_postgres_url(url: str) -> str:
    """Force the psycopg3 driver, matching app/database.py's postgres branch."""
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


def get_source_engine() -> Engine:
    """Build the MySQL (source) engine."""
    url = os.getenv("SOURCE_DATABASE_URL")
    if not url:
        db_user = os.getenv("DB_USER")
        db_pass = os.getenv("DB_PASS")
        db_host = os.getenv("DB_HOST")
        db_port = os.getenv("DB_PORT")
        db_name = os.getenv("DB_NAME")
        if not all([db_user, db_pass, db_host, db_port, db_name]):
            raise RuntimeError(
                "Set SOURCE_DATABASE_URL, or all of DB_USER/DB_PASS/DB_HOST/"
                "DB_PORT/DB_NAME, to point at the source MySQL database."
            )
        url = f"mysql+pymysql://{db_user}:{db_pass}@{db_host}:{db_port}/{db_name}"
    return create_engine(url)


def get_dest_engine() -> Engine:
    """Build the Postgres (destination) engine -- use the DIRECT connection,
    not the Supavisor pooler, for this bulk load."""
    url = (
        os.getenv("DEST_DATABASE_URL")
        or os.getenv("MIGRATION_DATABASE_URL")
        or os.getenv("DATABASE_URL")
    )
    if not url:
        raise RuntimeError(
            "Set DEST_DATABASE_URL (or MIGRATION_DATABASE_URL/DATABASE_URL) "
            "to point at the destination Postgres database."
        )
    return create_engine(_normalize_postgres_url(url))


def _transform_row(table_name: str, row: dict) -> dict:
    """Apply per-table value transforms. Currently only course_schedules.day."""
    if table_name == "course_schedules" and "day" in row:
        row = dict(row)
        row["day"] = DAY_NAME_MAP.get(row["day"], row["day"])
    return row


def copy_table(source_engine: Engine, dest_engine: Engine, table_name: str) -> int:
    """Copy all rows of one table from source to destination, preserving PKs.

    Returns the number of rows copied.
    """
    table = Base.metadata.tables[table_name]

    with source_engine.connect() as src_conn:
        rows = [dict(r._mapping) for r in src_conn.execute(select(table))]

    if not rows:
        print(f"  {table_name}: 0 rows (nothing to copy)")
        return 0

    rows = [_transform_row(table_name, row) for row in rows]

    with dest_engine.begin() as dest_conn:
        dest_conn.execute(table.insert(), rows)

    print(f"  {table_name}: copied {len(rows)} row(s)")
    return len(rows)


def reset_sequence(dest_engine: Engine, table_name: str) -> None:
    """Advance the Postgres SERIAL sequence for `table_name.id` past the max
    copied id, so the app's next INSERT doesn't collide with migrated rows."""
    with dest_engine.begin() as conn:
        conn.execute(
            text(
                f"""
                SELECT setval(
                    pg_get_serial_sequence('{table_name}', 'id'),
                    COALESCE((SELECT MAX(id) FROM {table_name}), 1),
                    (SELECT MAX(id) FROM {table_name}) IS NOT NULL
                )
                """
            )
        )


def migrate(source_engine: Engine, dest_engine: Engine) -> None:
    print("Copying tables (FK-safe order)...")
    for table_name in TABLE_ORDER:
        copy_table(source_engine, dest_engine, table_name)
        reset_sequence(dest_engine, table_name)


def verify(source_engine: Engine, dest_engine: Engine) -> bool:
    """Compare row counts per table, plus spot-check every Profile.email and
    every Course.code, between source and destination. Returns True if
    everything matches."""
    print("Verifying row counts...")
    ok = True
    for table_name in TABLE_ORDER:
        table = Base.metadata.tables[table_name]
        with source_engine.connect() as src_conn:
            src_count = src_conn.execute(
                select(text("count(*)")).select_from(table)
            ).scalar()
        with dest_engine.connect() as dest_conn:
            dest_count = dest_conn.execute(
                select(text("count(*)")).select_from(table)
            ).scalar()
        status = "OK" if src_count == dest_count else "MISMATCH"
        if src_count != dest_count:
            ok = False
        print(f"  {table_name}: source={src_count} dest={dest_count} [{status}]")

    print("Spot-checking Profile.email...")
    profiles = Base.metadata.tables["profiles"]
    with source_engine.connect() as src_conn:
        src_emails = {r[0] for r in src_conn.execute(select(profiles.c.email))}
    with dest_engine.connect() as dest_conn:
        dest_emails = {r[0] for r in dest_conn.execute(select(profiles.c.email))}
    if src_emails != dest_emails:
        ok = False
        missing = src_emails - dest_emails
        extra = dest_emails - src_emails
        print(f"  MISMATCH: missing in dest={missing} extra in dest={extra}")
    else:
        print(f"  OK: {len(src_emails)} email(s) match exactly")

    print("Spot-checking Course.code...")
    courses = Base.metadata.tables["courses"]
    with source_engine.connect() as src_conn:
        src_codes = {r[0] for r in src_conn.execute(select(courses.c.code))}
    with dest_engine.connect() as dest_conn:
        dest_codes = {r[0] for r in dest_conn.execute(select(courses.c.code))}
    if src_codes != dest_codes:
        ok = False
        missing = src_codes - dest_codes
        extra = dest_codes - src_codes
        print(f"  MISMATCH: missing in dest={missing} extra in dest={extra}")
    else:
        print(f"  OK: {len(src_codes)} code(s) match exactly")

    return ok


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Skip copying data; only run the row-count/spot-check verification.",
    )
    args = parser.parse_args()

    source_engine = get_source_engine()
    dest_engine = get_dest_engine()

    if not args.verify_only:
        migrate(source_engine, dest_engine)

    all_ok = verify(source_engine, dest_engine)
    if not all_ok:
        print("\nVerification FAILED -- see MISMATCH lines above.")
        sys.exit(1)
    print("\nVerification passed: source and destination match.")


if __name__ == "__main__":
    main()
