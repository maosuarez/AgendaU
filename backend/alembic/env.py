import os
import sys
from logging.config import fileConfig

from dotenv import dotenv_values
from sqlalchemy import engine_from_config
from sqlalchemy import pool

from alembic import context

# Make `app.*` importable when alembic is invoked from backend/ (the project
# convention -- see AGENTS.md).
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# The migration target comes only from the real environment plus backend/.env,
# captured here BEFORE importing app.database (whose load_dotenv() walks up and
# would pull a repo-root .env, which may hold the production
# MIGRATION_DATABASE_URL and silently win over a local DATABASE_URL).
# Production runs go through scripts/migrate_prod.sh, which injects
# .env.migration explicitly. Real environment variables win over backend/.env.
_BACKEND_ENV = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
_URL_ENV = {
    **{k: v for k, v in dotenv_values(_BACKEND_ENV).items() if v is not None},
    **os.environ,
}

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None and config.attributes.get("configure_logger", True):
    fileConfig(config.config_file_name)

# Import all models so they register on Base.metadata, then use that
# metadata as the autogenerate target -- app.database.Base / app.database.py
# is the single source of truth for the schema (see backend/app/database.py
# and openspec/changes/migrate-mysql-to-supabase/design.md).
#
# app/database.py builds a real engine as an import-time side effect based on
# ENV/DB_ENGINE. We only need Base.metadata here (the actual migration target
# URL is resolved separately below via MIGRATION_DATABASE_URL), so force the
# harmless in-memory SQLite branch for this import -- it's created and never
# used, avoiding a crash/real connection attempt if the ambient DB_ENGINE
# env vars aren't fully set the way the app runtime expects.
# When called from app.db_upgrade the app is already imported with its real
# ENV and passes its own connection, so leave ENV alone in that case.
if "connection" not in config.attributes:
    os.environ["ENV"] = "test"
from app.database import Base  # noqa: E402
import app.models  # noqa: E402,F401

target_metadata = Base.metadata


def _migration_database_url() -> str:
    """Resolve the DB URL Alembic should run DDL against.

    Migrations use the **direct** Postgres connection (port 5432), not the
    Supavisor transaction-mode pooler (port 6543) that the app runtime uses
    via DATABASE_URL -- DDL and long-lived migration sessions don't play well
    with transaction-mode pooling (see design.md's "Connection target"
    decision). Falls back to DATABASE_URL if no direct URL is configured
    (e.g. local Postgres in Docker, which has no pooler).
    """
    raw_url = _URL_ENV.get("MIGRATION_DATABASE_URL") or _URL_ENV.get("DATABASE_URL")
    if not raw_url:
        raise RuntimeError(
            "MIGRATION_DATABASE_URL (or DATABASE_URL) must be set to run Alembic migrations"
        )
    if raw_url.startswith("postgres://"):
        return raw_url.replace("postgres://", "postgresql+psycopg://", 1)
    if raw_url.startswith("postgresql://"):
        return raw_url.replace("postgresql://", "postgresql+psycopg://", 1)
    return raw_url


# Override the alembic.ini placeholder with the real URL from env vars.
# configparser treats "%" as interpolation syntax, so URL-encoded passwords
# (e.g. "%40" for "@") must be escaped as "%%" here.
# A caller may hand over an open connection (app.db_upgrade); then no URL
# is needed.
if "connection" not in config.attributes:
    config.set_main_option("sqlalchemy.url", _migration_database_url().replace("%", "%%"))


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode.

    This configures the context with just a URL
    and not an Engine, though an Engine is acceptable
    here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the
    script output.

    """
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode.

    In this scenario we need to create an Engine
    and associate a connection with the context.

    """
    def run(connection) -> None:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            # SQLite cannot ALTER constraints in place; batch mode recreates
            # the table instead (used by the term-aware catalog revisions).
            render_as_batch=connection.dialect.name == "sqlite",
        )
        with context.begin_transaction():
            context.run_migrations()

    given = config.attributes.get("connection")
    if given is not None:
        run(given)
        return

    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        run(connection)


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
