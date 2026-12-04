# Proposal

## Why

The catalog has no notion of academic period: course codes are globally unique, so loading a new semester collides with or mixes into the previous one. The 2027-1 offering read from SIGA (3,049 groups, 1,236 subjects) also does not fit the current shape: names longer than the 50-character `courses.subject` column, one subject name shared by several catalog codes, groups with several instructors, and several components (LEC, LAB, PRA) per subject.

## What Changes

- Add academic terms, with exactly one active term. Catalog reads and schedule generation work on the active term unless another is requested.
- Add subjects as their own entity (catalog code, full name, academic career). Each course row becomes a group of a subject within a term, with section, component and offering status.
- **BREAKING** (data model): course `code` becomes unique per term instead of globally.
- Allow several instructors per schedule block and widen the subject name to 255 characters (SIGA names reach 100).
- Add a paginated catalog listing. `GET /courses/all` keeps its response shape and returns the active term only.
- Make schema upgrades run through migrations everywhere, including existing local Docker volumes.
- Keep every existing course id, so comments keep pointing at their course.

Out of scope: loading the SIGA data (`add-siga-ingestion`) and changing the conflict rules (`generalize-conflict-engine`).

## Capabilities

### New Capabilities
- `academic-terms`: academic periods, the active term, and how reads are scoped to it.

### Modified Capabilities
- `courses`: code uniqueness becomes per term, search endpoints are scoped to a term, and a paginated listing is added. The delta also stops listing `GET /subjects` routes, which the application no longer serves.

## Impact

- **Order:** first change of the series. No dependencies.
- **Backend:** new models `term`, `subject`, `schedule_instructor`; `models/course.py`, `models/course_schedule.py`; `routers/courses.py`; Alembic migration; `entrypoint.sh`.
- **Frontend:** `app/courses/page.tsx` moves to the paginated listing. Other pages keep working unchanged.
- **Data:** the 47 existing groups are backfilled to term `2027-1`. All 47 have a class number and weekly pattern identical to a 2027-1 SIGA group.
- **Ops:** production needs a backup and `backend/scripts/migrate_prod.sh upgrade`.
