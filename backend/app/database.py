from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base
from sqlalchemy.pool import NullPool
import os
from dotenv import dotenv_values, find_dotenv

from app.config import get_env

# Same lookup as load_dotenv() (nearest .env walking up), without overriding
# real variables. MIGRATION_DATABASE_URL is never exported: the app does not
# use it, and leaking it into the process would make an in-process Alembic run
# (app.db_upgrade, tests, scripts) target that database instead of DATABASE_URL.
_NOT_EXPORTED = {"MIGRATION_DATABASE_URL"}
for _key, _value in dotenv_values(find_dotenv(usecwd=False)).items():
    if _value is not None and _key not in _NOT_EXPORTED and _key not in os.environ:
        os.environ[_key] = _value

ENV = get_env()
DB_ENGINE = os.getenv("DB_ENGINE", "sqlite").lower()

# ==========================================
# Automatic engine selection
# ==========================================

# 1. Tests MUST ALWAYS use SQLite in-memory
if ENV == "test":
    DATABASE_URL = "sqlite:///:memory:"
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False}
    )

# 2. SQLite for local environment (default when DB_ENGINE is unset)
elif DB_ENGINE == "sqlite":
    sqlite_path = os.getenv("SQLITE_PATH", "./data/dev.db")
    os.makedirs(os.path.dirname(sqlite_path), exist_ok=True)
    DATABASE_URL = f"sqlite:///{sqlite_path}?check_same_thread=False"
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False}
    )

# 3. PostgreSQL (Supabase) via connection pooler, for serverless deployments
elif DB_ENGINE == "postgres":
    _raw_url = os.getenv("DATABASE_URL")
    if not _raw_url:
        raise RuntimeError("DATABASE_URL must be set when DB_ENGINE=postgres")
    # Force the psycopg3 driver regardless of the scheme Supabase hands out
    # (postgres:// or postgresql://) -> postgresql+psycopg://
    if _raw_url.startswith("postgres://"):
        DATABASE_URL = _raw_url.replace("postgres://", "postgresql+psycopg://", 1)
    elif _raw_url.startswith("postgresql://"):
        DATABASE_URL = _raw_url.replace("postgresql://", "postgresql+psycopg://", 1)
    else:
        DATABASE_URL = _raw_url
    # DATABASE_URL is expected to point at Supabase's pooler (port 6543,
    # transaction mode), not the direct connection (port 5432). A serverless
    # function process is short-lived, so the app-level pool is disabled
    # (NullPool) rather than held across invocations -- Supavisor already
    # pools the real Postgres connections underneath.
    engine = create_engine(DATABASE_URL, poolclass=NullPool)

# 4. Anything else is a configuration mistake: fail loudly instead of guessing
else:
    raise RuntimeError(f"Unsupported DB_ENGINE '{DB_ENGINE}'. Use 'sqlite' or 'postgres'.")


SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()

# ==========================================
# Dependency injection
# ==========================================
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
