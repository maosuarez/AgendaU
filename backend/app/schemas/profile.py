from pydantic import BaseModel, Field, EmailStr, constr, model_validator, field_validator
from typing import List, Optional, Annotated
from app.schemas.comment import Comment

# -----------------------------
# BASE MODELS
# -----------------------------
class ProfileBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    bio: Optional[str] = None
    email: Optional[EmailStr] = None

# -----------------------------
# MODELS FOR CREATION
# -----------------------------
class ProfileCreate(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=100)]
    bio: Annotated[Optional[str], Field(max_length=255)] = None
    email: EmailStr
    # Role is NOT accepted during signup; it is always assigned by the backend.
    # The first registered user receives "creator"; subsequent users receive "viewer".
    # A creator can change roles via PATCH /auth/users/{id}/role.
    password: Annotated[str, Field(min_length=6, max_length=128)]

    model_config = {"extra": "ignore"}  # `role` field sent by client is discarded

    @field_validator('name', mode="before")
    def validate_name_words(cls, v: str):
        # Rule: no single word in name can exceed 20 characters
        words = v.strip().split()
        for w in words:
            if len(w) >= 20:
                raise ValueError("Each word in the name must have at most 20 characters")
        return v

    @model_validator(mode="before")
    def check_password_strength(cls, values):
        pwd = values.get("password")
        if pwd:
            if not any(c.isupper() for c in pwd):
                raise ValueError("Password must contain at least one uppercase letter")
            if not any(c.isdigit() for c in pwd):
                raise ValueError("Password must contain at least one number")
        return values


# -----------------------------
# ROLE ASSIGNMENT (creators only)
# -----------------------------
class RoleAssignment(BaseModel):
    role: Annotated[str, Field(pattern="^(creator|viewer)$")]

# -----------------------------
# MODELS FOR UPDATE
# -----------------------------
class ProfileUpdate(BaseModel):
    name: Optional[Annotated[str, Field(min_length=1, max_length=100)]] = None
    email: Optional[EmailStr] = None
    bio: Optional[Annotated[str, Field(max_length=255)]] = None

class PasswordUpdate(BaseModel):
    old_password: str
    new_password: Annotated[str, Field(min_length=6, max_length=128)]

    @model_validator(mode="before")
    def check_password_strength(cls, values):
        pwd = values.get("new_password")
        if pwd:
            if not any(c.isupper() for c in pwd):
                raise ValueError("Password must contain at least one uppercase letter")
            if not any(c.isdigit() for c in pwd):
                raise ValueError("Password must contain at least one number")
        return values

# -----------------------------
# RESPONSE MODELS
# -----------------------------
class ProfileResponse(BaseModel):
    id: int
    name: str
    # Plain str on output: input is validated with EmailStr, but the seeded
    # local profiles (admin@agendau.local, local@agendau.local) use the reserved
    # .local TLD, which EmailStr rejects and would turn responses into 500s.
    email: str
    bio: Optional[str]
    role: str

    model_config = {
        "from_attributes": True,
        # Extracts .value from SQLAlchemy enums (UserRole -> "creator" / "viewer")
        "use_enum_values": True,
    }

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class Profile(ProfileBase):
    id: int
    comments: List[Comment] = []

    model_config = {
        "from_attributes": True
    }

