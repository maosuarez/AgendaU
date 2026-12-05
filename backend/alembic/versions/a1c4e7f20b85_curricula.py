"""study plans per program and version

Adds ``curricula``, ``curriculum_semesters`` and ``curriculum_items``
(openspec add-curricula): versioned study plans with semester credit limits,
item credits and prerequisites. No student data is stored.

Revision ID: a1c4e7f20b85
Revises: f6d3b9a52e74
Create Date: 2026-12-04 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a1c4e7f20b85'
down_revision: Union[str, Sequence[str], None] = 'f6d3b9a52e74'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'curricula',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('program_code', sa.String(length=40), nullable=False),
        sa.Column('program_name', sa.String(length=200), nullable=False),
        sa.Column('version', sa.String(length=40), nullable=False),
        sa.Column('effective_from', sa.String(length=40), nullable=True),
        sa.Column('total_credits', sa.Integer(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('imported_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('program_code', 'version', name='uq_curriculum_program_version'),
    )
    op.create_index('ix_curricula_id', 'curricula', ['id'])
    op.create_table(
        'curriculum_semesters',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('curriculum_id', sa.Integer(), nullable=False),
        sa.Column('number', sa.Integer(), nullable=False),
        sa.Column('credit_limit', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['curriculum_id'], ['curricula.id'], name='fk_curriculum_semesters_curriculum_id', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('curriculum_id', 'number', name='uq_curriculum_semester'),
    )
    op.create_index('ix_curriculum_semesters_id', 'curriculum_semesters', ['id'])
    op.create_index('ix_curriculum_semesters_curriculum_id', 'curriculum_semesters', ['curriculum_id'])
    op.create_table(
        'curriculum_items',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('semester_id', sa.Integer(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('kind', sa.String(length=10), nullable=False),
        sa.Column('credits', sa.Integer(), nullable=False),
        sa.Column('category', sa.String(length=60), nullable=True),
        sa.Column('catalog_code', sa.String(length=40), nullable=True),
        sa.Column('requirement_text', sa.Text(), nullable=True),
        sa.Column('prerequisite_ids', sa.JSON(), nullable=False),
        sa.Column('corequisite_ids', sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(['semester_id'], ['curriculum_semesters.id'], name='fk_curriculum_items_semester_id', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_curriculum_items_id', 'curriculum_items', ['id'])
    op.create_index('ix_curriculum_items_semester_id', 'curriculum_items', ['semester_id'])


def downgrade() -> None:
    op.drop_index('ix_curriculum_items_semester_id', table_name='curriculum_items')
    op.drop_index('ix_curriculum_items_id', table_name='curriculum_items')
    op.drop_table('curriculum_items')
    op.drop_index('ix_curriculum_semesters_curriculum_id', table_name='curriculum_semesters')
    op.drop_index('ix_curriculum_semesters_id', table_name='curriculum_semesters')
    op.drop_table('curriculum_semesters')
    op.drop_index('ix_curricula_id', table_name='curricula')
    op.drop_table('curricula')
