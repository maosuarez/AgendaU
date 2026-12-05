"""deduplicate subjects by normalized name and store catalog code aliases

Adds ``subjects.normalized_name`` (unique) and ``subject_catalog_codes`` so
multiple catalog codes sharing a normalized subject name collapse into one
canonical ``Subject`` with normalized display casing.

Revision ID: c8f1a3b94d12
Revises: b7d2e9f41c06
Create Date: 2026-12-05 16:30:00.000000

"""
from typing import Dict, List, Sequence, Tuple, Union

from alembic import op
import sqlalchemy as sa

from app.text_search import fold, normalize_subject_name, prefer_subject_name, subject_name_key


revision: str = 'c8f1a3b94d12'
down_revision: Union[str, Sequence[str], None] = 'b7d2e9f41c06'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _is_mixed_case(text: str) -> bool:
    return any(c.isupper() for c in text) and any(c.islower() for c in text)


def _metadata_score(row) -> Tuple[int, int, int, int]:
    richness = sum(
        1 for val in (
            row["credits"], row["description"], row["area_code"],
            row["attributes"], row["prerequisites"], row["catalog_code"],
        )
        if val is not None
    )
    return (
        1 if _is_mixed_case(row["name"] or "") else 0,
        1 if row["description_source"] == "manual" else 0,
        richness,
        -row["id"],
    )


def upgrade() -> None:
    op.create_table(
        'subject_catalog_codes',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('subject_id', sa.Integer(), nullable=False),
        sa.Column('catalog_code', sa.String(length=40), nullable=False),
        sa.ForeignKeyConstraint(['subject_id'], ['subjects.id'], name='fk_subject_catalog_codes_subject_id', ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_subject_catalog_codes_id', 'subject_catalog_codes', ['id'])
    op.create_index('ix_subject_catalog_codes_subject_id', 'subject_catalog_codes', ['subject_id'])
    op.create_index('ix_subject_catalog_codes_catalog_code', 'subject_catalog_codes', ['catalog_code'], unique=True)

    with op.batch_alter_table('subjects') as batch:
        batch.add_column(sa.Column('normalized_name', sa.String(length=255), nullable=True))

    conn = op.get_bind()
    rows = conn.execute(sa.text(
        "SELECT id, catalog_code, name, career, area_code, area_name, credits, "
        "description, description_source, attributes, prerequisites, prerequisite_codes "
        "FROM subjects ORDER BY id"
    )).mappings().all()

    groups: Dict[str, List[dict]] = {}
    for r in rows:
        key = subject_name_key(r["name"] or "")
        groups.setdefault(key, []).append(dict(r))

    for key, members in groups.items():
        members.sort(key=_metadata_score, reverse=True)
        survivor = members[0]
        canonical_name = normalize_subject_name(survivor["name"] or "")
        for m in members[1:]:
            canonical_name = prefer_subject_name(canonical_name, m["name"] or "")

        all_codes: List[str] = []
        for m in members:
            c = m.get("catalog_code")
            if c and c not in all_codes:
                all_codes.append(c)

        # Merge missing metadata into survivor
        merged = dict(survivor)
        for col in ("career", "area_code", "area_name", "credits", "attributes", "prerequisites", "prerequisite_codes"):
            if merged[col] is None:
                for m in members[1:]:
                    if m[col] is not None:
                        merged[col] = m[col]
                        break
        if merged["description"] is None:
            for m in members[1:]:
                if m["description"] is not None:
                    merged["description"] = m["description"]
                    merged["description_source"] = m["description_source"]
                    break
        if merged["catalog_code"] is None and all_codes:
            merged["catalog_code"] = all_codes[0]

        survivor_id = survivor["id"]
        dup_ids = [m["id"] for m in members[1:]]

        if dup_ids:
            # Merge keywords before deleting duplicate subjects
            existing_kw = {
                fold(kw_row["keyword"])
                for kw_row in conn.execute(
                    sa.text("SELECT keyword FROM subject_keywords WHERE subject_id = :sid"),
                    {"sid": survivor_id},
                ).mappings().all()
            }
            for dup_id in dup_ids:
                dup_kws = conn.execute(
                    sa.text("SELECT id, keyword FROM subject_keywords WHERE subject_id = :did ORDER BY id"),
                    {"did": dup_id},
                ).mappings().all()
                for kw in dup_kws:
                    fkw = fold(kw["keyword"])
                    if fkw not in existing_kw:
                        existing_kw.add(fkw)
                        conn.execute(
                            sa.text("UPDATE subject_keywords SET subject_id = :sid WHERE id = :kid"),
                            {"sid": survivor_id, "kid": kw["id"]},
                        )
                    else:
                        conn.execute(
                            sa.text("DELETE FROM subject_keywords WHERE id = :kid"),
                            {"kid": kw["id"]},
                        )
                conn.execute(
                    sa.text("UPDATE courses SET subject_id = :sid, subject = :name WHERE subject_id = :did"),
                    {"sid": survivor_id, "name": canonical_name, "did": dup_id},
                )
                conn.execute(
                    sa.text("DELETE FROM subjects WHERE id = :did"),
                    {"did": dup_id},
                )

        conn.execute(
            sa.text("UPDATE courses SET subject = :name WHERE subject_id = :sid"),
            {"name": canonical_name, "sid": survivor_id},
        )
        conn.execute(
            sa.text(
                "UPDATE subjects SET name = :name, normalized_name = :norm, catalog_code = :code, "
                "career = :career, area_code = :area_code, area_name = :area_name, credits = :credits, "
                "description = :description, description_source = :description_source, "
                "attributes = :attributes, prerequisites = :prerequisites, prerequisite_codes = :prerequisite_codes "
                "WHERE id = :sid"
            ).bindparams(
                sa.bindparam("attributes", type_=sa.JSON()),
                sa.bindparam("prerequisite_codes", type_=sa.JSON()),
            ),
            {
                "sid": survivor_id,
                "name": canonical_name,
                "norm": key,
                "code": merged["catalog_code"],
                "career": merged["career"],
                "area_code": merged["area_code"],
                "area_name": merged["area_name"],
                "credits": merged["credits"],
                "description": merged["description"],
                "description_source": merged["description_source"],
                "attributes": merged["attributes"],
                "prerequisites": merged["prerequisites"],
                "prerequisite_codes": merged["prerequisite_codes"],
            },
        )
        for code in all_codes:
            conn.execute(
                sa.text("INSERT INTO subject_catalog_codes (subject_id, catalog_code) VALUES (:sid, :code)"),
                {"sid": survivor_id, "code": code},
            )

    with op.batch_alter_table('subjects') as batch:
        batch.alter_column('normalized_name', existing_type=sa.String(length=255), nullable=False)
    op.create_index('ix_subjects_normalized_name', 'subjects', ['normalized_name'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_subjects_normalized_name', table_name='subjects')
    with op.batch_alter_table('subjects') as batch:
        batch.drop_column('normalized_name')
    op.drop_index('ix_subject_catalog_codes_catalog_code', table_name='subject_catalog_codes')
    op.drop_index('ix_subject_catalog_codes_subject_id', table_name='subject_catalog_codes')
    op.drop_index('ix_subject_catalog_codes_id', table_name='subject_catalog_codes')
    op.drop_table('subject_catalog_codes')
