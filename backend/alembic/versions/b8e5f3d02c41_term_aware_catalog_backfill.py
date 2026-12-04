"""term-aware catalog, step 2: backfill, then constrain

- Creates term ``2027-1`` as the active term and assigns every course to it.
- Creates one subject per distinct course name (no catalog code yet).
- Copies each course's teacher as the primary instructor of its blocks.
- Translates Spanish day names to English.
- Makes ``term_id``/``subject_id`` NOT NULL and swaps the global
  ``uq_course_code`` for a per-term ``uq_course_term_code``.
- On PostgreSQL, enables row level security (no policies) on the new tables
  and on ``auth_attempts`` so Supabase's data API cannot read them. The
  backend connects as the table owner and is unaffected.

Every existing course id is kept, so comments keep their references.

Revision ID: b8e5f3d02c41
Revises: a7d4e2c91b30
Create Date: 2026-12-04 12:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b8e5f3d02c41'
down_revision: Union[str, Sequence[str], None] = 'a7d4e2c91b30'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INITIAL_TERM = '2027-1'

SPANISH_DAYS = {
    'lunes': 'Monday',
    'martes': 'Tuesday',
    'miercoles': 'Wednesday',
    'miércoles': 'Wednesday',
    'jueves': 'Thursday',
    'viernes': 'Friday',
    'sabado': 'Saturday',
    'sábado': 'Saturday',
    'domingo': 'Sunday',
}

RLS_TABLES = ('terms', 'subjects', 'schedule_instructors', 'auth_attempts')


def upgrade() -> None:
    bind = op.get_bind()

    bind.execute(
        sa.text("INSERT INTO terms (code, is_active) VALUES (:code, :active)"),
        {"code": INITIAL_TERM, "active": True},
    )
    bind.execute(
        sa.text("UPDATE courses SET term_id = (SELECT id FROM terms WHERE code = :code)"),
        {"code": INITIAL_TERM},
    )

    bind.execute(sa.text(
        "INSERT INTO subjects (name) SELECT DISTINCT subject FROM courses ORDER BY subject"
    ))
    bind.execute(sa.text(
        "UPDATE courses SET subject_id = "
        "(SELECT MIN(s.id) FROM subjects s WHERE s.name = courses.subject)"
    ))

    bind.execute(sa.text(
        "INSERT INTO schedule_instructors (schedule_id, teacher_id, position) "
        "SELECT cs.id, c.teacher_id, 0 FROM course_schedules cs "
        "JOIN courses c ON c.id = cs.course_id WHERE c.teacher_id IS NOT NULL"
    ))

    # SQLite's lower() folds ASCII only; the accented letter is never the
    # first one, so lower() is enough for both engines.
    for spanish, english in SPANISH_DAYS.items():
        bind.execute(
            sa.text("UPDATE course_schedules SET day = :en WHERE lower(day) = :es"),
            {"en": english, "es": spanish},
        )

    with op.batch_alter_table('courses') as batch:
        batch.alter_column('term_id', existing_type=sa.Integer(), nullable=False)
        batch.alter_column('subject_id', existing_type=sa.Integer(), nullable=False)
        batch.drop_constraint('uq_course_code', type_='unique')
        batch.create_unique_constraint('uq_course_term_code', ['term_id', 'code'])

    if bind.dialect.name == 'postgresql':
        for table in RLS_TABLES:
            op.execute(f'ALTER TABLE {table} ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    bind = op.get_bind()
    terms = bind.execute(sa.text("SELECT COUNT(*) FROM terms")).scalar()
    if terms and terms > 1:
        raise RuntimeError(
            "Refusing to downgrade: more than one academic term exists, so "
            "course codes may no longer be globally unique."
        )

    if bind.dialect.name == 'postgresql':
        # auth_attempts had RLS disabled before this revision.
        op.execute('ALTER TABLE auth_attempts DISABLE ROW LEVEL SECURITY')

    with op.batch_alter_table('courses') as batch:
        batch.drop_constraint('uq_course_term_code', type_='unique')
        batch.create_unique_constraint('uq_course_code', ['code'])
        batch.alter_column('subject_id', existing_type=sa.Integer(), nullable=True)
        batch.alter_column('term_id', existing_type=sa.Integer(), nullable=True)

    # Data created by the backfill is dropped with its tables/columns by the
    # previous revision's downgrade. Day names stay in English.
    bind.execute(sa.text("DELETE FROM schedule_instructors"))
    bind.execute(sa.text("UPDATE courses SET term_id = NULL, subject_id = NULL"))
    bind.execute(sa.text("DELETE FROM subjects"))
    bind.execute(sa.text("DELETE FROM terms"))
