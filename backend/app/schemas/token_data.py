from pydantic import BaseModel, EmailStr, Field
from typing import Optional
from datetime import datetime

# -------------------------
# Additional Auth schemas (complements profile schema)
# -------------------------

class Token(BaseModel):
    """Schema for JWT token response"""
    access_token: str
    token_type: str = "bearer"
    # True after logging in with the seeded local admin's default password
    must_change_password: bool = False

class TokenData(BaseModel):
    """Schema for decoded token data"""
    email: Optional[str] = None
    user_id: Optional[int] = None
    pwd_change_required: bool = False

class ProfileResponseWithDates(BaseModel):
    """Extended schema with audit timestamps"""
    id: int
    name: str
    email: str
    bio: Optional[str]
    role: str
    created_at: datetime
    updated_at: Optional[datetime]
    must_change_password: bool = False

    model_config = {
        "from_attributes": True,
        "use_enum_values": True,
    }