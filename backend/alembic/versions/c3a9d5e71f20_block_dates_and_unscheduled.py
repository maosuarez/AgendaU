"""block date ranges; day and times may be unscheduled

Adds ``course_schedules.start_date`` / ``end_date`` (NULL = whole term) and
lets ``day``, ``start_time`` and ``end_time`` be NULL for blocks published
"to be determined" (generalize-conflict-engine).

Revision ID: c3a9d5e71f20
Revises: b8e5f3d02c41
Create Date: 2026-12-04 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c3a9d5e71f20'
down_revision: Union[str, Sequence[str], None] = 'b8e5f3d02c41'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('course_schedules') as batch:
        batch.add_column(sa.Column('start_date', sa.Date(), nullable=True))
        batch.add_column(sa.Column('end_date', sa.Date(), nullable=True))
        batch.alter_column('day', existing_type=sa.String(length=20), nullable=True)
        batch.alter_column('start_time', existing_type=sa.Time(), nullable=True)
        batch.alter_column('end_time', existing_type=sa.Time(), nullable=True)


def downgrade() -> None:
    bind = op.get_bind()
    pending = bind.execute(sa.text(
        "SELECT COUNT(*) FROM course_schedules "
        "WHERE day IS NULL OR start_time IS NULL OR end_time IS NULL"
    )).scalar()
    if pending:
        raise RuntimeError(
            f"Refusing to downgrade: {pending} schedule blocks have no day or time."
        )
    with op.batch_alter_table('course_schedules') as batch:
        batch.alter_column('end_time', existing_type=sa.Time(), nullable=False)
        batch.alter_column('start_time', existing_type=sa.Time(), nullable=False)
        batch.alter_column('day', existing_type=sa.String(length=20), nullable=False)
        batch.drop_column('end_date')
        batch.drop_column('start_date')
