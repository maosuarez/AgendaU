# Design

## Context

The catalog holds subjects (`subjects`, with optional `catalog_code`, `credits` and prerequisite text) and the term's groups; `programs`/`program_electives` hold curated elective lists imported by creators with `PUT /programs/{code}` (see `add-elective-explorer`). Nothing models the full plan of a program, its semesters or its versions. The project is university-agnostic: plans are prepared per installation from its own documents, and those files never enter the repository. Requirements are in `specs/curricula/spec.md`.

## Goals / Non-Goals

**Goals:**
- One import format that fits plans with or without per-semester totals, with elective/emphasis slots, corequisites and free-text requirements (the 2024-1 and 2025-1 Ingeniería Informática plans are the reference cases).
- Fail fast on structural errors a creator must fix in the file; report, but accept, catalog gaps that only time or another import can fix.

**Non-Goals:**
- Student plan choice, passed subjects, progress or credit checks against a selection (later change; that data stays on the device).
- Linking plans to `programs` elective lists, or using plans in recommendations.
- Parsing PDFs or images of plans.

## Decisions

### 1. Three tables, separate from `programs`
`curricula` (program_code, program_name, version, effective_from, declared total_credits, notes, imported_at; unique program_code + version), `curriculum_semesters` (curriculum_id, number, credit_limit; unique curriculum_id + number) and `curriculum_items` (semester_id, position, name, kind, credits, category, catalog_code, requirement_text, prerequisites and corequisites as JSON lists of item ids). Cascading deletes from the plan down.
*Alternative:* add versions and semesters to `programs`. Rejected: elective lists are keyed by program code only and are already used by recommendations; mixing both would make this change modify `elective-discovery`. A later change can relate them by program code.

### 2. Prerequisites stored as item ids, referenced by name in the file
The file references items by name (as printed in plan documents). The import resolves names with the existing `fold` (case/accents/whitespace-insensitive) to the item being created and stores the target item ids in JSON. Elective slots repeat names ("Electiva"), so a reference that matches more than one item is rejected as ambiguous.
*Alternative:* a separate edge table. Rejected: edges are only read with their plan and replaced as a whole on import, so a JSON list keeps it simple; ids are stable because they live and die with the plan.

### 3. Catalog matching at import time, stored as a code
For `kind = subject`: an explicit `catalog_code` must exist in `subjects`, otherwise it is reported as unmatched and stored as `NULL`, so readers never see a dangling code. Without a code, `fold(name)` is compared with `fold(subject.name)`; exactly one hit stores its code, several hits are reported as ambiguous. The result is a snapshot: re-importing the plan re-matches it after the catalog changes.
*Alternative:* match at read time. Rejected: the match should be visible and reviewed by the creator in the import report, and read paths stay cheap.

### 4. Credit limits
`credit_limit` defaults to the sum of the semester's item credits; a declared limit lower than that sum rejects the import. A declared plan total that differs from the computed sum is only reported, because published plan documents sometimes disagree with their own rows (the 2024-1 document says 164 while its rows add up to 163).

### 5. One import function, two entry points
`app/curricula.py::import_curriculum(db, CurriculumIn) -> report` holds validation, matching and replacement. `PUT /curricula/{program_code}/{version}` (creator) and the CLI `python -m app.curriculum_import validate|import FILE` call it; `validate` runs it inside a transaction that is rolled back. Errors are a `CurriculumError` turned into 400 (API) or exit code 1 (CLI).
*Alternative:* only the endpoint (as programs do). Rejected: operators load these files like catalog snapshots, from a shell, also against production.

### 6. Limits
Pydantic bounds the file: up to 20 semesters, 40 items per semester, credits 0-60 per item and per semester limit, names up to 200 characters, requirement text up to 500, category up to 60, up to 10 prerequisites/corequisites per item. Unknown fields are forbidden so typos fail loudly.

## Risks / Trade-offs

- [Plan item names differ from catalog names ("Inglés 3" vs "INGLES III")] → reported as unmatched; the creator adds `catalog_code` to those items and re-imports.
- [Stale matches after a catalog publication renames or removes a code] → re-import the plan; the report shows the new state. A later change can re-match automatically if needed.
- [JSON id lists are not enforced by foreign keys] → they are written only by the import, inside the same transaction as the items they point to, and deleted with them.

## Migration Plan

One Alembic revision creating the three tables (additive, no backfill). Production: `backend/scripts/migrate_prod.sh check` then `upgrade`. Rollback: the revision's downgrade drops the three tables; no other table depends on them.
