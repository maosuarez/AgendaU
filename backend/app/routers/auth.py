import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from datetime import timedelta
from app.database import get_db
from app import rate_limit
from app.models.profile import Profile, UserRole, burn_password_check
from app.models.shared_schedule import SharedSchedule

# Import schemas from profile schema
from app.schemas.profile import (
    ProfileCreate,
    ProfileUpdate,
    PasswordUpdate,
    ProfileResponse,
    RoleAssignment,
)

# Import additional auth schemas
from app.schemas.token_data import Token, ProfileResponseWithDates

from app.auth import (
    create_access_token,
    get_current_user,
    get_current_user_allow_pending_password,
    get_current_creator,
    is_local_env,
    DEFAULT_ADMIN_ALIAS,
    DEFAULT_ADMIN_EMAIL,
    DEFAULT_ADMIN_PASSWORD,
    auth_disabled,
    ACCESS_TOKEN_EXPIRE_MINUTES,
)

logger = logging.getLogger("app")

router = APIRouter(prefix="/auth", tags=["Authentication"])

# -------------------------
# Auth mode discovery (public)
# -------------------------
@router.get("/mode")
def get_auth_mode():
    """Tells clients whether authentication is disabled (local Docker no-auth mode)."""
    return {"auth_disabled": auth_disabled()}


NOT_AVAILABLE_WITHOUT_AUTH = "Not available when authentication is disabled"


# -------------------------
# Signup
# -------------------------
@router.post("/signup", response_model=ProfileResponse, status_code=status.HTTP_201_CREATED)
def signup(user_data: ProfileCreate, request: Request, db: Session = Depends(get_db)):
    """
    Registers a new user.

    - **name**: User's name (each word at most 20 characters)
    - **email**: Unique email
    - **password**: Password (minimum 6 characters, must contain uppercase letter and digit)
    - **bio**: Optional biography (maximum 255 characters)

    The role is **not** accepted during signup: every new account is a `viewer`.
    The first creator comes from `python -m app.cli create-admin` (or the local
    admin seed); a `creator` can change roles via `PATCH /auth/users/{id}/role`.
    """
    # Rate limit per client IP, before touching profiles. Every attempt that
    # passes the check counts, successful or not.
    ip = rate_limit.client_ip(request)
    rate_limit.enforce(db, (rate_limit.SIGNUP_IP, ip))
    rate_limit.record(db, (rate_limit.SIGNUP_IP, ip))

    try:
        # Check if email already exists
        existing_user = db.query(Profile).filter(Profile.email == user_data.email).first()
        if existing_user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email is already registered"
            )

        # Signup always creates a viewer. Creators come from the operator CLI
        # (create-admin), the local admin seed, no-auth mode, or a role change.
        assigned_role = UserRole.viewer

        new_user = Profile(
            name=user_data.name,
            email=user_data.email,
            bio=user_data.bio,
            role=assigned_role,
        )
        new_user.set_password(user_data.password)

        db.add(new_user)
        db.commit()
        db.refresh(new_user)

        return new_user

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")


# -------------------------
# Login
# -------------------------
@router.post("/login", response_model=Token)
def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    """
    Logs in and returns a JWT token.
    
    - **email**: User email
    - **password**: Password
    """
    # Rate limit failed logins per account and per client IP, before any
    # password check. Same 429 whether or not the account exists.
    attempt_keys = (
        (rate_limit.LOGIN_USER, rate_limit.normalize_username(form_data.username)),
        (rate_limit.LOGIN_IP, rate_limit.client_ip(request)),
    )
    rate_limit.enforce(db, *attempt_keys)

    try:
        # Find user by email
        username = form_data.username
        # Local-only convenience: "admin" logs in as the seeded default admin.
        if is_local_env() and username.strip().lower() == DEFAULT_ADMIN_ALIAS:
            username = DEFAULT_ADMIN_EMAIL

        user = db.query(Profile).filter(Profile.email == username).first()
        
        if user is None:
            # Same cost as a real check, so timing doesn't reveal unknown emails
            burn_password_check(form_data.password)
        # One message for both cases: never reveal whether the email exists
        if user is None or not user.check_password(form_data.password):
            rate_limit.record(db, *attempt_keys)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid credentials",
                headers={"WWW-Authenticate": "Bearer"},
            )
        
        # Create JWT token
        access_token_expires = timedelta(minutes=int(ACCESS_TOKEN_EXPIRE_MINUTES))
        # The password was just verified, so comparing the submitted value is
        # enough to know the seeded admin still uses the default password.
        must_change = (
            user.email == DEFAULT_ADMIN_EMAIL
            and form_data.password == DEFAULT_ADMIN_PASSWORD
        )
        claims = {"sub": user.email, "user_id": user.id}
        if must_change:
            claims["pwd_change_required"] = True
        access_token = create_access_token(
            data=claims,
            expires_delta=access_token_expires
        )

        return {
            "access_token": access_token,
            "token_type": "bearer",
            "must_change_password": must_change,
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")


# -------------------------
# Get current profile (requires authentication)
# -------------------------
@router.get("/profile", response_model=ProfileResponseWithDates)
def get_profile(current_user: Profile = Depends(get_current_user_allow_pending_password)):
    """
    Gets the authenticated user's profile with audit timestamps.
    
    **Requires authentication**: Yes (Bearer token)
    """
    try:
        return current_user
    except Exception as e:
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")


# -------------------------
# -------------------------
# Update profile (requires authentication)
# -------------------------
@router.put("/profile", response_model=ProfileResponse)
def update_profile(
    profile_data: ProfileUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Updates the authenticated user's profile.
    
    **Requires authentication**: Yes (Bearer token)
    
    - **name**: New name (optional)
    - **email**: New email (optional)
    - **bio**: New bio (optional)
    """
    try:
        # Update fields if provided
        if profile_data.name is not None:
            current_user.name = profile_data.name
        
        if profile_data.email is not None:
            # Check that the new email is not in use
            existing_user = db.query(Profile).filter(
                Profile.email == profile_data.email,
                Profile.id != current_user.id
            ).first()
            if existing_user:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Email is already in use by another user"
                )
            current_user.email = profile_data.email
        
        if profile_data.bio is not None:
            current_user.bio = profile_data.bio
        
        db.commit()
        db.refresh(current_user)
        
        return current_user

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")


# -------------------------
# Change password (requires authentication)
# -------------------------
@router.put("/profile/password", status_code=status.HTTP_200_OK)
def change_password(
    password_data: PasswordUpdate,
    current_user: Profile = Depends(get_current_user_allow_pending_password),
    db: Session = Depends(get_db)
):
    """
    Changes the authenticated user's password.
    
    **Requires authentication**: Yes (Bearer token)
    
    - **old_password**: Current password
    - **new_password**: New password (minimum 6 characters, must contain uppercase letter and digit)
    """
    if auth_disabled():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=NOT_AVAILABLE_WITHOUT_AUTH,
        )

    try:
        # Verify current password
        if not current_user.check_password(password_data.old_password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect"
            )
        
        # Set new password
        current_user.set_password(password_data.new_password)
        db.commit()
        
        return {"message": "Password updated successfully"}

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")


# -------------------------
# Delete profile (requires authentication)
# -------------------------
@router.delete("/profile", status_code=status.HTTP_204_NO_CONTENT)
def delete_profile(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Deletes the authenticated user's profile.

    **Requires authentication**: Yes (Bearer token)

    This action is irreversible and will delete all associated comments.
    """
    if auth_disabled():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=NOT_AVAILABLE_WITHOUT_AUTH,
        )

    try:
        # Check that user is not the primary admin (lowest id)
        primary_admin = db.query(Profile).order_by(Profile.id).first()
        if primary_admin and primary_admin.id == current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="The primary admin cannot delete their own account"
            )

        # shared_schedules has FK to profiles without cascade: clean them first.
        db.query(SharedSchedule).filter(
            (SharedSchedule.sender_id == current_user.id)
            | (SharedSchedule.recipient_id == current_user.id)
        ).delete(synchronize_session=False)

        db.delete(current_user)
        db.commit()
        return None

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")


# -------------------------
# Role assignment (creators only)
# -------------------------
@router.patch("/users/{user_id}/role", response_model=ProfileResponse)
def assign_role(
    user_id: int,
    role_data: RoleAssignment,
    current_user: Profile = Depends(get_current_creator),
    db: Session = Depends(get_db),
):
    """
    Changes another user's role.

    **Requires authentication**: Yes (Bearer token)
    **Requires role**: `creator`

    - **user_id**: ID of the user whose role is being assigned
    - **role**: `"creator"` or `"viewer"`

    A creator cannot change their own role (prevents accidental lockout).
    """
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot change your own role",
        )

    target_user = db.query(Profile).filter(Profile.id == user_id).first()
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Check that target is not the primary admin
    primary_admin = db.query(Profile).order_by(Profile.id).first()
    if primary_admin and primary_admin.id == target_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot change role of primary admin"
        )

    try:
        target_user.role = UserRole(role_data.role)
        db.commit()
        db.refresh(target_user)
        return target_user

    except Exception as e:
        db.rollback()
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")


# -------------------------
# List users (creators only)
# -------------------------
@router.get("/users", response_model=List[ProfileResponse])
def list_users(
    current_user: Profile = Depends(get_current_creator),
    db: Session = Depends(get_db),
):
    """
    Lists all registered users.
    Requires creator role.
    """
    users = db.query(Profile).order_by(Profile.id).all()
    return users


# -------------------------
# Delete another user (creators only)
# -------------------------
@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    current_user: Profile = Depends(get_current_creator),
    db: Session = Depends(get_db),
):
    """
    Deletes another user.

    **Requires role**: `creator`

    - You cannot delete your own account via this endpoint (use `DELETE /auth/profile`).
    - The primary admin (lowest id) cannot be deleted.
    - Cleans up shared schedules where the user participates; comments
      and saved schedules cascade-delete.
    """
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use DELETE /auth/profile to delete your own account",
        )

    target_user = db.query(Profile).filter(Profile.id == user_id).first()
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    primary_admin = db.query(Profile).order_by(Profile.id).first()
    if primary_admin and primary_admin.id == target_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot delete primary admin",
        )

    try:
        # shared_schedules has FK to profiles without cascade: clean them first.
        db.query(SharedSchedule).filter(
            (SharedSchedule.sender_id == user_id)
            | (SharedSchedule.recipient_id == user_id)
        ).delete(synchronize_session=False)

        # comments and saved_schedules cascade-delete in Profile model.
        db.delete(target_user)
        db.commit()
        return None

    except Exception:
        db.rollback()
        logger.exception("Error deleting user")
        raise HTTPException(status_code=500, detail="Internal server error")
