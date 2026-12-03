from sqlalchemy import Column, DateTime, Index, Integer, String
from app.database import Base


class AuthAttempt(Base):
    """One login failure or signup attempt, used for rate limiting (see app/rate_limit.py).

    Stored in the database so the limits hold across Vercel instances and uvicorn
    workers. created_at is naive UTC, written by the application on every engine.
    """

    __tablename__ = "auth_attempts"

    id = Column(Integer, primary_key=True)
    # login_user | login_ip | signup_ip
    scope = Column(String(20), nullable=False)
    # Normalized username or client IP
    key = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=False), nullable=False)

    __table_args__ = (
        Index("ix_auth_attempts_scope_key_created", "scope", "key", "created_at"),
        Index("ix_auth_attempts_created_at", "created_at"),
    )
