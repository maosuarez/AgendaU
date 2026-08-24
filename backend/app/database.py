from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base
from sqlalchemy.pool import NullPool
import os
from dotenv import load_dotenv

load_dotenv()

ENV = os.getenv("ENV", "local").lower()
DB_ENGINE = os.getenv("DB_ENGINE", "mysql").lower()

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

# 2. SQLite for local environment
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

# 4. MySQL for production / local (kept temporarily for rollback; see
# openspec/changes/migrate-mysql-to-supabase)
else:
    _base_url = (
        f"mysql+pymysql://{os.getenv('DB_USER')}:{os.getenv('DB_PASS')}"
        f"@{os.getenv('DB_HOST')}:{os.getenv('DB_PORT')}/{os.getenv('DB_NAME')}"
    )
    # SSL is opt-in: activated only if DB_SSL_CA points to an existing file.
    # In local (Docker without cert) DB_SSL_CA is not defined -> no SSL.
    # In Azure or another provider with cert, define DB_SSL_CA=/path/to/cert.pem.
    _ssl_ca = os.getenv("DB_SSL_CA", "")
    if _ssl_ca and os.path.isfile(_ssl_ca):
        DATABASE_URL = f"{_base_url}?ssl_ca={_ssl_ca}"
    else:
        DATABASE_URL = _base_url
    engine = create_engine(DATABASE_URL, pool_pre_ping=True)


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
