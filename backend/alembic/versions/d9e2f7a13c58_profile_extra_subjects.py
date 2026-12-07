"""passed subjects outside the study plan

Adds ``profile_curricula.extra_subjects`` (openspec
study-plan-admin-and-passed-subjects): passed catalog subjects that are not
plan items, each optionally filling an elective or emphasis slot.

Revision ID: d9e2f7a13c58
Revises: c8f1a3b94d12
Create Date: 2026-12-07 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd9e2f7a13c58'
down_revision: Union[str, Sequence[str], None] = 'c8f1a3b94d12'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('profile_curricula') as batch:
        batch.add_column(sa.Column('extra_subjects', sa.JSON(), server_default='[]', nullable=False))


def downgrade() -> None:
    with op.batch_alter_table('profile_curricula') as batch:
        batch.drop_column('extra_subjects')
