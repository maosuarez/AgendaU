from datetime import datetime, timedelta
from typing import Optional
from jose import JWTError, jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.profile import Profile
from app.schemas.token_data import TokenData
import os

# -------------------------
# JWT Configuration
# -------------------------
# IMPORTANT: In production, use environment variables
SECRET_KEY = os.getenv('SECRET_KEY')
ALGORITHM = os.getenv('ALGORITHM', "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = os.getenv('ACCESS_TOKEN_EXPIRE_MINUTES', 30)

# OAuth2 scheme to get token from header
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")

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
        
        token_data = TokenData(email=email, user_id=user_id)
        return token_data
    except JWTError:
        raise credentials_exception

# -------------------------
# Dependencies to protect routes
# -------------------------
async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> Profile:
    """
    Gets the current user from the JWT token.
    This dependency is used to protect routes.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    token_data = verify_token(token, credentials_exception)
    
    user = db.query(Profile).filter(Profile.id == token_data.user_id).first()
    if user is None:
        raise credentials_exception
    
    return user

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