# Design

## Context

- `courses` holds `subject` (String(50)), `code` (unique integer) and one `teacher_id`. `course_schedules` holds `day`, `start_time`, `end_time`, `location`.
- Local Docker builds the schema with `Base.metadata.create_all` in `entrypoint.sh`, which never adds columns to an existing table. Production uses Alembic (current head `3c1e9a7d2b4f`).
- Production holds 47 courses, 58 schedule blocks, 24 teachers, saved and shared schedules stored as JSON snapshots, and comments with a `course_id` foreign key.
- 9 production schedule rows still store Spanish day names.
- A `siga` schema (tables `sections`, `meetings`, `sections_import`, `meetings_import`) holds the 2027-1 snapshot. It was created outside Alembic and the app does not read it.

## Goals / Non-Goals

**Goals:**
- Hold several terms without collisions.
- Upgrade without losing ids, comments, saved schedules or the current API contract.
- Behave the same on SQLite (tests, dev) and PostgreSQL.

**Non-Goals:**
- Importing SIGA data.
- Changing generation semantics beyond filtering by term.

## Decisions

### 1. Extend `courses` instead of replacing it
A row in `courses` keeps its id and now means "group". New nullable-then-backfilled columns: `term_id`, `subject_id`, `section`, `component`, `status`, `is_active`. `subject` (the name) stays as a denormalized column so existing queries and responses keep working.
- *Alternative:* new `sections` table and drop `courses`. It forces rewriting comments, routes and the frontend at once. Rejected.

### 2. Expand, backfill, then constrain
One revision adds tables and columns and widens `subject` to 255. A second one backfills (create term `2027-1` as active, create one subject per distinct existing name, link rows, translate Spanish days) and only then sets `NOT NULL` and swaps `uq_course_code` for a unique `(term_id, code)`. Subjects created by the backfill have no catalog code until ingestion reconciles them.

### 3. Subject identity
`subjects` is unique on `catalog_code` when present (for example `MATFISEI21302`). Names are not unique.

### 4. Instructors
`schedule_instructors(schedule_id, teacher_id, position)`. `courses.teacher_id` remains the primary instructor and `teacher_full_name` in responses is unchanged. Responses gain an `instructors` list per block.

### 5. Listing
New `GET /courses?term=&page=&page_size=&q=` with `page_size` at most 100. `GET /courses/all` stays for compatibility.

### 6. Local upgrades
`entrypoint.sh` runs migrations instead of relying on `create_all`: on an empty database, upgrade from base; on a database with tables but no `alembic_version`, stamp the revision matching its tables and then upgrade. It runs once, before workers start.

### 7. Row level security
Production tables are reachable through Supabase's data API. The migration enables row level security, without public policies, on every new table and on `auth_attempts`, where it is currently disabled. The backend connects as the table owner and is unaffected. SQLite skips this step.

## Risks / Trade-offs

- [The previous backend cannot create courses once `term_id` is required] → freeze course editing between migrating and deploying.
- [A migration fails halfway in production] → take a dump first; each revision is transactional on PostgreSQL; downgrade provided.
- [Initial revision may not create every table on an empty database] → a test upgrades an empty database to head and compares with the models.
- [SQLite cannot alter constraints in place] → use Alembic batch operations and test both engines.
- [Downgrade after a second term is loaded would break global uniqueness] → downgrade refuses when more than one term exists.

## Migration Plan

1. Dump production. 2. Rehearse the upgrade on a restored copy. 3. `migrate_prod.sh check`, then `upgrade`. 4. Deploy backend, then frontend. 5. Verify counts: 47 courses, 58 blocks, no Spanish days.
Rollback: redeploy the previous build, run the downgrade, or restore the dump.

## Open Questions

None.
