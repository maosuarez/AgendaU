## 1. Decisions to confirm before starting

- [x] 1.1 Confirm who provisions the Supabase project and record its credentials somewhere the team actually uses (not committed to the repo) — blocks everything else
- [x] 1.2 Confirm current MySQL row counts per table (`SELECT COUNT(*) FROM profiles; ... courses; ... course_schedules; ... comments; ... saved_schedules; ... shared_schedules; ... teachers;`) and decide maintenance-window vs. incremental-sync cutover accordingly (see `design.md` Open Questions) — Resolved 2026-12-02: production started from an empty Supabase database (no MySQL data carried over), so no cutover window was needed.
- [x] 1.3 Confirm sequencing with `translate-site-to-english` (day-of-week value rewrite) — decide whether that change's data transform happens inside this migration's ETL step or separately, per `design.md` — Resolved 2026-12-02: the owner rewrote course_schedules.day to English directly in Supabase; verified only Tuesday/Wednesday/Thursday/Friday remain.

## 2. Provisioning

- [x] 2.1 Create the Supabase project (or staging + production projects) and verify you can connect with `psql` using both the pooler (port 6543) and direct (port 5432) connection strings
- [x] 2.2 Record the two connection strings as new env vars (e.g. `DATABASE_URL` for the pooler, `DATABASE_URL_DIRECT` or `MIGRATION_DATABASE_URL` for direct) in `.env.example` (placeholders only) and in the real deployment target's secret store

## 3. Backend: dependencies and engine selection

- [x] 3.1 Add `psycopg[binary]` (psycopg3) to `backend/requirements.txt` and verify `pip install -r requirements.txt` succeeds in a clean venv with Python 3.11
- [x] 3.2 Add a new engine-selection branch in `backend/app/database.py` (e.g. `DB_ENGINE=postgres`) building a `postgresql+psycopg://` URL from env vars, using `poolclass=NullPool` (or a small explicit pool) per `design.md`'s serverless connection-pooling decision, and verify the app boots locally against the staging Supabase project (`uvicorn app.main:app --reload` with the new env vars set)
- [x] 3.3 Keep the existing `mysql` branch unchanged (do not remove yet) and verify `ENV=test` (SQLite in-memory) and `DB_ENGINE=sqlite` are unaffected by running `pytest -vv --cov=app`

## 4. Schema migrations (Alembic)

- [x] 4.1 Run `alembic init` in `backend/` (or wherever the project convention places it) and configure `alembic.ini`/`env.py` to read the target DB URL from the same env vars as `database.py`, and to import `Base.metadata` from `app.database` as the autogenerate target
- [x] 4.2 Generate the initial migration from current models (`alembic revision --autogenerate -m "initial schema"`) and manually review the generated script against `docs/DATABASE.md`'s entity list for correctness (types, nullability, foreign keys, unique constraints)
- [x] 4.3 Apply the migration to the staging Supabase project via the **direct** connection (`alembic upgrade head`) and verify with `psql \dt` / `\d <table>` that the resulting schema matches expectations
- [x] 4.4 Update `docs/DATABASE.md` if any type or constraint had to change during Postgres translation (e.g. if any MySQL-specific type was found that wasn't caught during design)

## 5. Data migration script

- [x] 5.1 Write a one-off ETL script (e.g. `backend/scripts/migrate_to_supabase.py`) that: connects to the source MySQL engine and the destination Postgres engine using the existing SQLAlchemy models, reads all rows table-by-table in FK-safe order (profiles → teachers → courses → course_schedules → comments → saved_schedules → shared_schedules), and inserts them into Postgres preserving primary keys
- [x] 5.2 If task 1.3 decided the day-of-week rewrite happens here: add the `Lunes→Monday` etc. mapping to the `course_schedules.day` transform step in this same script
- [x] 5.3 Add a verification step to the script (or a follow-up script) that compares row counts per table between source and destination, and spot-checks a sample of rows (e.g. every `Profile.email`, every `Course.code`) for exact match
- [x] 5.4 Run the script against the **staging** Supabase project and verify the verification step reports a clean match
- [x] 5.5 Manually spot-check the three `ilike`-based search endpoints (`/courses/search/subjects`, `/courses/search/teachers`, `/courses/search/locations`) against the migrated staging data for expected results, per `design.md`'s risk note on collation differences

## 6. Preview / staging verification

- [x] 6.1 Deploy the backend (Vercel preview deployment or equivalent staging environment) pointed at the staging Supabase project via the pooler connection string
- [x] 6.2 Run `pytest -vv --cov=app` against this environment if feasible, and manually exercise: signup/login, course CRUD + bulk import, schedule generation, save/share a schedule, comments, admin user management
- [x] 6.3 Load-test with several concurrent requests to confirm the pooler/`NullPool` configuration doesn't exhaust connections (a simple concurrent `ab`/`hey`/`locust` run against `/health-db` and `/courses/all` is enough for a first pass) — Done 2026-12-02 against production: 30 requests each to /health-db and /courses/all at concurrency 10, all 200 (avg 0.86s / 0.62s), no connection errors in Postgres logs.

## 7. Production cutover

- [x] 7.1 Re-run the data migration script (task 5) against the **production** Supabase project, following the maintenance-window or incremental-sync approach decided in task 1.2 — Not applicable: production started from an empty Supabase database.
- [x] 7.2 Update production environment variables (`DB_ENGINE=postgres` and the Supabase pooler connection string) and deploy
- [x] 7.3 Verify `/health` and `/health-db` return healthy, and smoke-test the core flows in production — Verified 2026-12-02 after deploying 3117163: /health, /health-db, /courses/all return 200; protected routes return 401 without a token.
- [x] 7.4 Monitor error rates for the agreed rollback window (e.g. one week) with the Azure MySQL database left untouched and reachable, per `design.md`'s rollback strategy

## 8. Cleanup (only after the rollback window passes with no issues)

- [x] 8.1 Remove the `mysql` branch from `backend/app/database.py` and the `DB_SSL_CA`/cert-handling code
- [x] 8.2 Remove `PyMySQL` from `backend/requirements.txt` and verify `pip install -r requirements.txt` still succeeds
- [x] 8.3 Update `docs/DEPLOYMENT.md` to replace the Azure MySQL sections with Supabase setup/connection instructions, and update `docker-compose.yml` to drop the MySQL service (keep SQLite dev override as-is)
- [x] 8.4 Update `.env.example` to remove MySQL-specific vars (`DB_SSL_CA`, etc.) and document the new Supabase-related vars
- [x] 8.5 Decommission the Azure MySQL instance
