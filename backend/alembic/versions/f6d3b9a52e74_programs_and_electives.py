"""programs and their elective lists

Adds ``programs`` and ``program_electives`` (openspec add-elective-explorer):
curated, per-program lists of subjects that count as electives. No student
data is stored.

Revision ID: f6d3b9a52e74
Revises: e5c2a8f41d63
Create Date: 2026-12-05 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f6d3b9a52e74'
down_revision: Union[str, Sequence[str], None] = 'e5c2a8f41d63'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'programs',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('code', sa.String(length=40), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('version', sa.String(length=40), nullable=True),
        sa.Column('categories', sa.JSON(), nullable=False),
        sa.Column('imported_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('code'),
    )
    op.create_index('ix_programs_id', 'programs', ['id'])
    op.create_table(
        'program_electives',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('program_id', sa.Integer(), nullable=False),
        sa.Column('category', sa.String(length=100), nullable=False),
        sa.Column('catalog_code', sa.String(length=40), nullable=False),
        sa.ForeignKeyConstraint(['program_id'], ['programs.id'], name='fk_program_electives_program_id', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('program_id', 'category', 'catalog_code', name='uq_program_elective'),
    )
    op.create_index('ix_program_electives_id', 'program_electives', ['id'])
    op.create_index('ix_program_electives_program_id', 'program_electives', ['program_id'])


def downgrade() -> None:
    op.drop_index('ix_program_electives_program_id', table_name='program_electives')
    op.drop_index('ix_program_electives_id', table_name='program_electives')
    op.drop_table('program_electives')
    op.drop_index('ix_programs_id', table_name='programs')
    op.drop_table('programs')
