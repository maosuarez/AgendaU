"""add auth_attempts (login/signup rate limiting)

Revision ID: 3c1e9a7d2b4f
Revises: fbdfc6041a6d
Create Date: 2026-12-03 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '3c1e9a7d2b4f'
down_revision: Union[str, Sequence[str], None] = 'fbdfc6041a6d'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'auth_attempts',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('scope', sa.String(length=20), nullable=False),
        sa.Column('key', sa.String(length=255), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=False), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        'ix_auth_attempts_scope_key_created', 'auth_attempts', ['scope', 'key', 'created_at']
    )
    op.create_index('ix_auth_attempts_created_at', 'auth_attempts', ['created_at'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_auth_attempts_created_at', table_name='auth_attempts')
    op.drop_index('ix_auth_attempts_scope_key_created', table_name='auth_attempts')
    op.drop_table('auth_attempts')
