"""term-aware catalog, step 1 (expand): terms, subjects, block instructors

Adds the new tables and nullable columns and widens ``courses.subject``.
Nothing is constrained yet; the next revision backfills and constrains.

Revision ID: a7d4e2c91b30
Revises: 3c1e9a7d2b4f
Create Date: 2026-12-04 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a7d4e2c91b30'
down_revision: Union[str, Sequence[str], None] = '3c1e9a7d2b4f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'terms',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('code', sa.String(length=20), nullable=False),
        sa.Column('name', sa.String(length=100), nullable=True),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('code'),
    )
    op.create_index(op.f('ix_terms_id'), 'terms', ['id'], unique=False)

    op.create_table(
        'subjects',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('catalog_code', sa.String(length=40), nullable=True),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('career', sa.String(length=20), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('catalog_code'),
    )
    op.create_index(op.f('ix_subjects_id'), 'subjects', ['id'], unique=False)

    op.create_table(
        'schedule_instructors',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('schedule_id', sa.Integer(), nullable=False),
        sa.Column('teacher_id', sa.Integer(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False, server_default='0'),
        sa.ForeignKeyConstraint(['schedule_id'], ['course_schedules.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['teacher_id'], ['teachers.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('schedule_id', 'teacher_id', name='uq_schedule_instructor'),
    )
    op.create_index(op.f('ix_schedule_instructors_id'), 'schedule_instructors', ['id'], unique=False)
    op.create_index(
        op.f('ix_schedule_instructors_schedule_id'), 'schedule_instructors', ['schedule_id'], unique=False
    )

    with op.batch_alter_table('courses') as batch:
        batch.alter_column('subject', existing_type=sa.String(length=50),
                           type_=sa.String(length=255), existing_nullable=False)
        batch.add_column(sa.Column('term_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('subject_id', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('section', sa.String(length=20), nullable=True))
        batch.add_column(sa.Column('component', sa.String(length=10), nullable=True))
        batch.add_column(sa.Column('status', sa.String(length=20), nullable=True))
        batch.add_column(sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()))
        batch.create_foreign_key('fk_courses_term_id', 'terms', ['term_id'], ['id'])
        batch.create_foreign_key('fk_courses_subject_id', 'subjects', ['subject_id'], ['id'])
        batch.create_index(batch.f('ix_courses_term_id'), ['term_id'], unique=False)
        batch.create_index(batch.f('ix_courses_subject_id'), ['subject_id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('courses') as batch:
        batch.drop_index(batch.f('ix_courses_subject_id'))
        batch.drop_index(batch.f('ix_courses_term_id'))
        batch.drop_constraint('fk_courses_subject_id', type_='foreignkey')
        batch.drop_constraint('fk_courses_term_id', type_='foreignkey')
        batch.drop_column('is_active')
        batch.drop_column('status')
        batch.drop_column('component')
        batch.drop_column('section')
        batch.drop_column('subject_id')
        batch.drop_column('term_id')
        batch.alter_column('subject', existing_type=sa.String(length=255),
                           type_=sa.String(length=50), existing_nullable=False)
    op.drop_index(op.f('ix_schedule_instructors_schedule_id'), table_name='schedule_instructors')
    op.drop_index(op.f('ix_schedule_instructors_id'), table_name='schedule_instructors')
    op.drop_table('schedule_instructors')
    op.drop_index(op.f('ix_subjects_id'), table_name='subjects')
    op.drop_table('subjects')
    op.drop_index(op.f('ix_terms_id'), table_name='terms')
    op.drop_table('terms')
