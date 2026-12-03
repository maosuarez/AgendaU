"""Login and signup rate limiting (spec: auth-rate-limiting).

Attempts are rows in auth_attempts, so every backend instance sharing the
database sees the same counts. Limits are constants on purpose: simple to read,
nothing to misconfigure.
"""
import math
import random
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException, Request, status
from sqlalchemy.orm import Session

from app.auth import auth_disabled
from app.models.auth_attempt import AuthAttempt

LOGIN_USER = "login_user"
LOGIN_IP = "login_ip"
SIGNUP_IP = "signup_ip"

# scope -> (max attempts, window)
LIMITS = {
    LOGIN_USER: (5, timedelta(minutes=15)),
    LOGIN_IP: (20, timedelta(minutes=15)),
    SIGNUP_IP: (5, timedelta(minutes=60)),
}
# Rows older than the longest window never affect a decision.
RETENTION = max(window for _, window in LIMITS.values())
GLOBAL_PRUNE_PROBABILITY = 1 / 50

TOO_MANY_ATTEMPTS = "Too many attempts. Try again later."
MAX_KEY_LENGTH = 255


def utcnow() -> datetime:
    """Naive UTC, stored the same way on SQLite and Postgres."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def client_ip(request: Request) -> str:
    """Last X-Forwarded-For entry (written by the nearest trusted proxy), else the peer.

    Assumes the backend is only reachable through the frontend proxy or the
    hosting platform: a client can forge entries to the left, never the last one.
    """
    forwarded = request.headers.get("x-forwarded-for", "")
    hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
    if hops:
        return hops[-1][:MAX_KEY_LENGTH]
    if request.client and request.client.host:
        return request.client.host[:MAX_KEY_LENGTH]
    return "unknown"


def normalize_username(username: str) -> str:
    return (username or "").strip().lower()[:MAX_KEY_LENGTH]


def retry_after(db: Session, scope: str, key: str) -> Optional[int]:
    """Seconds until an attempt for (scope, key) is accepted again, or None if allowed now."""
    if auth_disabled():
        return None
    limit, window = LIMITS[scope]
    now = utcnow()
    recent = db.query(AuthAttempt.created_at).filter(
        AuthAttempt.scope == scope,
        AuthAttempt.key == key,
        AuthAttempt.created_at > now - window,
    )
    count = recent.count()
    if count < limit:
        return None
    # Allowed again once enough of the oldest attempts leave the window to drop
    # the count below the limit.
    leaving = recent.order_by(AuthAttempt.created_at.asc()).limit(count - limit + 1).all()
    unblock_at = leaving[-1].created_at + window
    return max(1, math.ceil((unblock_at - now).total_seconds()))


def enforce(db: Session, *checks: tuple[str, str]) -> None:
    """Raises 429 if any (scope, key) is over its limit; Retry-After covers all of them."""
    waits = [w for scope, key in checks if (w := retry_after(db, scope, key)) is not None]
    if waits:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=TOO_MANY_ATTEMPTS,
            headers={"Retry-After": str(max(waits))},
        )


def record(db: Session, *entries: tuple[str, str]) -> None:
    """Stores one attempt per (scope, key) and prunes expired rows. Commits."""
    if auth_disabled():
        return
    now = utcnow()
    cutoff = now - RETENTION
    for scope, key in entries:
        db.add(AuthAttempt(scope=scope, key=key, created_at=now))
        db.query(AuthAttempt).filter(
            AuthAttempt.scope == scope,
            AuthAttempt.key == key,
            AuthAttempt.created_at <= cutoff,
        ).delete(synchronize_session=False)
    if random.random() < GLOBAL_PRUNE_PROBABILITY:
        db.query(AuthAttempt).filter(AuthAttempt.created_at <= cutoff).delete(
            synchronize_session=False
        )
    db.commit()
