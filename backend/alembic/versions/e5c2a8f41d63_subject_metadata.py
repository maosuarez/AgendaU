"""subject descriptive data and keywords

Adds area, credits, description (with source), attributes and prerequisite
text/codes to ``subjects``, and ``subject_keywords`` with the source of each
keyword (openspec add-course-metadata). All nullable: existing subjects show
as "unknown" until a snapshot or a creator fills them.

Revision ID: e5c2a8f41d63
Revises: d4b7e1f90a52
Create Date: 2026-12-05 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e5c2a8f41d63'
down_revision: Union[str, Sequence[str], None] = 'd4b7e1f90a52'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('subjects') as batch:
        batch.add_column(sa.Column('area_code', sa.String(length=20), nullable=True))
        batch.add_column(sa.Column('area_name', sa.String(length=100), nullable=True))
        batch.add_column(sa.Column('credits', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('description', sa.Text(), nullable=True))
        batch.add_column(sa.Column('description_source', sa.String(length=10), nullable=True))
        batch.add_column(sa.Column('attributes', sa.JSON(), nullable=True))
        batch.add_column(sa.Column('prerequisites', sa.Text(), nullable=True))
        batch.add_column(sa.Column('prerequisite_codes', sa.JSON(), nullable=True))
    op.create_index('ix_subjects_area_code', 'subjects', ['area_code'])
    op.create_table(
        'subject_keywords',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('subject_id', sa.Integer(), nullable=False),
        sa.Column('keyword', sa.String(length=50), nullable=False),
        sa.Column('source', sa.String(length=10), nullable=False),
        sa.ForeignKeyConstraint(['subject_id'], ['subjects.id'], name='fk_subject_keywords_subject_id', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('subject_id', 'keyword', name='uq_subject_keyword'),
    )
    op.create_index('ix_subject_keywords_id', 'subject_keywords', ['id'])
    op.create_index('ix_subject_keywords_subject_id', 'subject_keywords', ['subject_id'])


def downgrade() -> None:
    op.drop_index('ix_subject_keywords_subject_id', table_name='subject_keywords')
    op.drop_index('ix_subject_keywords_id', table_name='subject_keywords')
    op.drop_table('subject_keywords')
    op.drop_index('ix_subjects_area_code', table_name='subjects')
    with op.batch_alter_table('subjects') as batch:
        for column in ('prerequisite_codes', 'prerequisites', 'attributes', 'description_source',
                       'description', 'credits', 'area_name', 'area_code'):
            batch.drop_column(column)
