
# Import necessary SQLAlchemy classes and functions
from sqlalchemy import (
    Column,
    Integer,
    String,
    DateTime,
    Enum,
    func,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.database import Base  # Base class for models
import enum  # For defining enumerations
from passlib.context import CryptContext  # For secure password handling

# -------------------------
# Configuration for password hashing
# -------------------------
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Function to generate password hash
def hash_password(password: str) -> str:
    return pwd_context.hash(password)

# Function to verify if password matches hash
def verify_password(password: str, hashed: str) -> bool:
    return pwd_context.verify(password, hashed)

# -------------------------
# Enum for User Roles
# -------------------------
class UserRole(enum.Enum):
    creator = "creator"  # User with creation permissions
    viewer = "viewer"    # User with read-only permissions

# -------------------------
# Profile Model
# -------------------------
class Profile(Base):
    __tablename__ = "profiles"  # Table name in the database

    # Primary key
    id = Column(Integer, primary_key=True, index=True)

    # Basic data
    name = Column(String(100), nullable=False)  # User's name
    bio = Column(String(255), nullable=True)    # Optional bio

    # Unique and required email
    email = Column(String(120), nullable=False, unique=True, index=True)

    # Password hash (plain text password is never stored)
    password_hash = Column(String(255), nullable=False)

    # User role (Enum)
    role = Column(Enum(UserRole), nullable=False, default=UserRole.viewer)

    # Audit: creation and update timestamps
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationship with comments (one profile can have many comments)
    comments = relationship(
        "Comment",
        back_populates="profile",
        cascade="all, delete-orphan"
    )

    # Relationship with saved schedules
    saved_schedules = relationship(
        "SavedSchedule",
        back_populates="profile",
        cascade="all, delete-orphan"
    )

    # Transient, NOT a column: set per request from the JWT's pwd_change_required
    # claim (see app/auth.py) so GET /auth/profile can report it.
    must_change_password = False

    # Helper methods for handling passwords
    def set_password(self, password: str):
        self.password_hash = hash_password(password)

    def check_password(self, password: str) -> bool:
        return verify_password(password, self.password_hash)

    # -------------------------
    # Constraints and Indexes
    # -------------------------
    __table_args__ = (
        UniqueConstraint('email', name='uq_profile_email'),  # Guarantees unique email
    )
