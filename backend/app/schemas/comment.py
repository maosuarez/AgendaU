from pydantic import BaseModel, model_validator
from datetime import datetime

# Database model schema:
# id: int
# content: str
# profile_id: int
# course_id: int
# created_at: DateTime

from pydantic import BaseModel, Field, model_validator
from typing import Optional
from datetime import datetime

# -------------------------
# Schemas for Comment
# -------------------------

class CommentBase(BaseModel):
    """Base schema for comments"""
    content: str = Field(..., min_length=1, max_length=500)
    course_id: Optional[int] = None

class CommentCreate(CommentBase):
    """
    Schema for creating a comment.
    
    The profile_id is automatically obtained from the authenticated user.
    """
    pass

class CommentUpdate(BaseModel):
    """
    Schema for updating a comment.
    
    Only content can be updated.
    """
    content: str = Field(..., min_length=1, max_length=500)

class CommentResponse(BaseModel):
    """Schema for comment response"""
    id: int
    content: str
    profile_id: int
    course_id: Optional[int]
    created_at: datetime
    
    # Author information (optional, useful for display)
    author_name: Optional[str] = None
    author_email: Optional[str] = None

    @model_validator(mode="after")
    def fill_author_fields(self):
        """
        Fills author_name and author_email automatically
        if ORM loads comment.profile relationship.
        """
        profile = getattr(self, "profile", None)

        if profile is not None:
            self.author_name = getattr(profile, "name", None)
            self.author_email = getattr(profile, "email", None)

        return self

    model_config = {"from_attributes": True}

class CommentListResponse(BaseModel):
    """Schema for paginated comment list"""
    total: int
    page: int
    page_size: int
    comments: list[CommentResponse]

# Comment - DB model mirror
class Comment(CommentBase):
    id: int
    created_at: datetime

    class ConfigDict:
        orm_mode = True