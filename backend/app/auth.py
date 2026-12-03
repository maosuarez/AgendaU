from datetime import datetime, timedelta
from typing import Optional
import secrets
from jose import JWTError, jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.profile import Profile, UserRole
from app.schemas.token_data import TokenData
import logging
import os

# -------------------------
# JWT Configuration
# -------------------------
# IMPORTANT: In production, use environment variables
SECRET_KEY = os.getenv('SECRET_KEY')
ALGORITHM = os.getenv('ALGORITHM', "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = os.getenv('ACCESS_TOKEN_EXPIRE_MINUTES', 30)

# OAuth2 scheme to get token from header
# auto_error=False: a missing token must not be rejected here, because in no-auth
# mode requests without a token are valid. get_current_user raises the 401 itself.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login", auto_error=False)

# -------------------------
# Local no-auth mode (AUTH_DISABLED=true, local Docker only)
# -------------------------
LOCAL_USER_EMAIL = "local@agendau.local"


def auth_disabled() -> bool:
    """True when AUTH_DISABLED=true. Read on every call so tests can toggle it."""
    return os.getenv("AUTH_DISABLED", "").strip().lower() == "true"


def assert_auth_mode_is_safe(env: str, auth_disabled: bool, database_url: str) -> None:
    """Refuse no-auth mode outside a local environment or against Supabase."""
    if not auth_disabled:
        return
    if env != "local":
        raise RuntimeError(
            "AUTH_DISABLED=true is only allowed when ENV=local "
            f"(current ENV={env!r}). Unset AUTH_DISABLED."
        )
    url = (database_url or "").lower()
    if "supabase.co" in url or "supabase.com" in url:
        raise RuntimeError(
            "AUTH_DISABLED=true cannot be used with a Supabase database. Unset AUTH_DISABLED."
        )


# Public placeholder keys (compose default, common template values). Signing tokens
# with any of these lets anyone forge a token for any account.
PLACEHOLDER_SECRET_KEYS = {
    "local-dev-not-secret",
    "change-me",
    "changeme",
    "secret",
    "your-secret-key",
}
MIN_SECRET_KEY_LENGTH = 32


def assert_secret_key_is_safe(env: str, auth_disabled: bool, secret_key: Optional[str]) -> None:
    """Refuse to start with login enabled and a missing (or, off-local, public) SECRET_KEY."""
    if auth_disabled or env == "test":
        return
    key = (secret_key or "").strip()
    if not key:
        raise RuntimeError(
            "SECRET_KEY is required when login is enabled (AUTH_DISABLED is not true). "
            "Generate one with: python -c \"import secrets; print(secrets.token_urlsafe(48))\""
        )
    if env != "local" and key.lower() in PLACEHOLDER_SECRET_KEYS:
        raise RuntimeError(
            f"SECRET_KEY is a public placeholder and cannot be used with ENV={env!r}: "
            "anyone could forge login tokens. Set a long random SECRET_KEY."
        )
    if len(key) < MIN_SECRET_KEY_LENGTH:
        logging.getLogger("app").warning(
            "SECRET_KEY is shorter than %d characters; use a long random value.",
            MIN_SECRET_KEY_LENGTH,
        )


def get_or_create_local_user(db: Session) -> Profile:
    """Returns the single local creator profile, creating it on first use."""
    user = db.query(Profile).filter(Profile.email == LOCAL_USER_EMAIL).first()
    if user is not None:
        return user

    user = Profile(name="Local User", email=LOCAL_USER_EMAIL, role=UserRole.creator)
    # Random password nobody knows: the account cannot be logged into.
    user.set_password(secrets.token_urlsafe(32))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # A concurrent request created it first (unique email): reuse that row.
        db.rollback()
        return db.query(Profile).filter(Profile.email == LOCAL_USER_EMAIL).one()
    db.refresh(user)
    return user

# -------------------------
# Default local admin (ENV=local with auth enabled only)
# -------------------------
DEFAULT_ADMIN_EMAIL = "admin@agendau.local"
DEFAULT_ADMIN_PASSWORD = "admin"
DEFAULT_ADMIN_ALIAS = "admin"
PASSWORD_CHANGE_REQUIRED = "Password change required"


def is_local_env() -> bool:
    return os.getenv("ENV", "local").strip().lower() == "local"


def seed_default_admin(db: Session) -> bool:
    """Creates admin@agendau.local / admin as creator on an empty local database.

    Only runs with ENV=local and auth enabled, and only when no profile exists.
    The default password deliberately skips the signup strength rule; the first
    login with it forces a change (see the pwd_change_required JWT claim).
    Returns True if the admin was created.
    """
    if not is_local_env() or auth_disabled():
        return False
    if db.query(Profile).count() > 0:
        return False
    admin = Profile(name="Admin", email=DEFAULT_ADMIN_EMAIL, role=UserRole.creator)
    admin.set_password(DEFAULT_ADMIN_PASSWORD)
    db.add(admin)
    try:
        db.commit()
    except IntegrityError:
        # Another worker seeded it first.
        db.rollback()
        return False
    return True

# -------------------------
# Functions to create and verify tokens
# -------------------------
def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    """Creates a JWT access token"""
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def verify_token(token: str, credentials_exception):
    """Verifies and decodes a JWT token"""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        user_id: int = payload.get("user_id")
        
        if email is None or user_id is None:
            raise credentials_exception
        
        token_data = TokenData(
            email=email,
            user_id=user_id,
            pwd_change_required=bool(payload.get("pwd_change_required", False)),
        )
        return token_data
    except JWTError:
        raise credentials_exception

# -------------------------
# Dependencies to protect routes
# -------------------------
def _resolve_user(token: Optional[str], db: Session, allow_pending_password: bool) -> Profile:
    """Shared resolver for the auth dependencies below."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if auth_disabled():
        return get_or_create_local_user(db)

    if token is None:
        raise credentials_exception

    token_data = verify_token(token, credentials_exception)

    user = db.query(Profile).filter(Profile.id == token_data.user_id).first()
    if user is None:
        raise credentials_exception

    if token_data.pwd_change_required and not allow_pending_password:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=PASSWORD_CHANGE_REQUIRED,
        )
    # Transient (non-column) flag, serialized by GET /auth/profile.
    user.must_change_password = token_data.pwd_change_required
    return user


async def get_current_user(
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> Profile:
    """
    Gets the current user from the JWT token.
    This dependency is used to protect routes. Tokens issued after a
    default-credential login (pwd_change_required claim) are rejected with 403.
    """
    return _resolve_user(token, db, allow_pending_password=False)


async def get_current_user_allow_pending_password(
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> Profile:
    """
    Like get_current_user, but also accepts tokens that still require a password
    change. Only for GET /auth/profile and PUT /auth/profile/password.
    """
    return _resolve_user(token, db, allow_pending_password=True)

async def get_current_creator(
    current_user: Profile = Depends(get_current_user)
) -> Profile:
    """
    Verifies that the current user has the creator role.
    Use this dependency for routes requiring creator permissions.
    """
    role_value = current_user.role.value if hasattr(current_user.role, "value") else current_user.role
    if role_value != "creator":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have sufficient permissions"
        )
    return current_user