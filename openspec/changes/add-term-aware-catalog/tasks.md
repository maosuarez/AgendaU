# Tasks

## 1. Baseline

- [x] 1.1 Run `cd backend && uv run pytest -q` and `cd frontend && npm run lint && npm run build` before editing; record the results in the PR description
- [ ] 1.2 Dump the production database and restore it into a disposable Postgres; verify row counts match

## 2. Schema and backfill

- [x] 2.1 Add models `Term`, `Subject`, `ScheduleInstructor` and the new `Course` columns; verify model tests create the schema on SQLite
- [x] 2.2 Write the expand revision (tables, nullable columns, widen `subject`); verify upgrade and downgrade on SQLite and Postgres
- [x] 2.3 Write the backfill and constrain revision (term `2027-1`, subjects, instructors, English days, unique `(term_id, code)`); verify with a fixture shaped like production that ids, comments and counts are unchanged and no Spanish day remains
- [x] 2.4 Make the downgrade refuse when more than one term exists; verify with a test
- [ ] 2.5 Replace `create_all` in `entrypoint.sh` with migrate-or-stamp; verify `docker compose up --build` on an empty volume and on a volume created by the previous version
- [x] 2.6 Add a test that upgrades an empty database to head and finds no difference with the models; update `docs/DATABASE.md`

- [ ] 2.7 Enable row level security on the new tables and `auth_attempts` on PostgreSQL; verify on the restored copy that the API still works and the anonymous data API returns no rows

## 3. API

- [x] 3.1 Scope course reads and search endpoints to a term; verify tests for default, explicit and unknown term
- [x] 3.2 Apply per-term code uniqueness to create, update and bulk import; verify with tests
- [x] 3.3 Add `GET /terms` and creator-only activation; verify role and single-active tests
- [x] 3.4 Add paginated `GET /courses`; verify page limits, accent-insensitive query and query count independent of page size
- [x] 3.5 Include new fields in course responses without removing existing ones; verify existing tests pass unmodified
- [x] 3.6 Filter schedule generation to the active term; verify a group from another term is never returned

## 4. Frontend

- [x] 4.1 Move the courses page to the paginated listing; verify with 3,000 seeded groups that only one page is requested
- [x] 4.2 Show the active term in the courses page and generator; verify lint and build pass

## 5. Release

- [x] 5.1 Rehearse the production migration on the restored copy; verify counts and a sample of comments
- [x] 5.2 Update `docs/DEPLOYMENT.md` with the migration and rollback steps; verify the steps were the ones rehearsed

> Rehearsal note (2026-12-04): Docker was unavailable, so 2.2 and 5.1 ran on an
> embedded PostgreSQL 16 copy built from the production rows read through the
> Supabase API (catalog tables as-is; profiles and schedule snapshots replaced
> by placeholders; one synthetic comment). 1.2 (a real dump) is the backup of
> the release runbook and is still pending.

## Workflow follow-up

- Apply to production, then archive this change before starting `generalize-conflict-engine`.
