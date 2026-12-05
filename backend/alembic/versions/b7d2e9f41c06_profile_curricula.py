"""a user's chosen study plan and passed items

Adds ``profile_curricula`` (openspec add-profile-curriculum): one row per
profile with the chosen plan (program code + version) and passed item keys.

Revision ID: b7d2e9f41c06
Revises: a1c4e7f20b85
Create Date: 2026-12-05 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b7d2e9f41c06'
down_revision: Union[str, Sequence[str], None] = 'a1c4e7f20b85'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'profile_curricula',
        sa.Column('profile_id', sa.Integer(), nullable=False),
        sa.Column('program_code', sa.String(length=40), nullable=False),
        sa.Column('version', sa.String(length=40), nullable=False),
        sa.Column('passed_keys', sa.JSON(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.ForeignKeyConstraint(['profile_id'], ['profiles.id'], name='fk_profile_curricula_profile_id', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('profile_id'),
    )


def downgrade() -> None:
    op.drop_table('profile_curricula')
