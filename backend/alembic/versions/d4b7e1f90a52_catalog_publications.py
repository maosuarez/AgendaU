"""catalog publication records

Adds ``catalog_publications``: one row per published catalog snapshot, with
the ids it created and the previous state of what it changed, so a
publication can be reverted (add-siga-ingestion). ``courses.teacher_id`` is
already nullable, so imported groups without instructor need no change.

Revision ID: d4b7e1f90a52
Revises: c3a9d5e71f20
Create Date: 2026-12-04 20:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd4b7e1f90a52'
down_revision: Union[str, Sequence[str], None] = 'c3a9d5e71f20'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'catalog_publications',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('term_id', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
        sa.Column('source', sa.String(length=40), nullable=False),
        sa.Column('snapshot_sha256', sa.String(length=64), nullable=False),
        sa.Column('extracted_at', sa.String(length=40), nullable=True),
        sa.Column('counts', sa.JSON(), nullable=False),
        sa.Column('previous_state', sa.JSON(), nullable=False),
        sa.Column('reverted_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['term_id'], ['terms.id'], name='fk_catalog_publications_term_id'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_catalog_publications_id', 'catalog_publications', ['id'])
    op.create_index('ix_catalog_publications_term_id', 'catalog_publications', ['term_id'])


def downgrade() -> None:
    op.drop_index('ix_catalog_publications_term_id', table_name='catalog_publications')
    op.drop_index('ix_catalog_publications_id', table_name='catalog_publications')
    op.drop_table('catalog_publications')
