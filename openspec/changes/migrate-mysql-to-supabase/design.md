## Context

See `proposal.md` for motivation. Current state (verified against source, not just docs):

- `backend/app/database.py` selects an engine at import time: `ENV=test` → SQLite in-memory (unaffected by this change); `DB_ENGINE=sqlite` → SQLite file (unaffected); anything else → MySQL via `mysql+pymysql://{DB_USER}:{DB_PASS}@{DB_HOST}:{DB_PORT}/{DB_NAME}`, with `pool_pre_ping=True` and optional `ssl_ca=` if `DB_SSL_CA` points to an existing file.
- No Alembic wiring today despite `alembic==1.17.2` already sitting in `backend/requirements.txt`. Schema is created via `Base.metadata.create_all(bind=engine)` in `backend/app/main.py`, gated to `ENV in ("local", "test")` only — production is expected to already have the schema (per the "Nota" comment in `main.py`).
- No dialect-specific SQL in application code: the only cross-dialect-sensitive calls are three `.ilike()` uses in `backend/app/routers/courses.py` (subject/teacher-name/location search), which SQLAlchemy compiles natively on Postgres (real `ILIKE`) and emulates on MySQL/SQLite today — this migration is a net simplification here, not a risk.
- `backend/app/models/*.py` uses plain SQLAlchemy column types (`Integer`, `String(n)`, `Time`, `DateTime`, an `Enum` for `Profile.role`) — nothing MySQL-dialect-specific (no `mysql.TINYINT`, no `mysql.LONGTEXT`, etc.) was found, so type translation to Postgres should be mechanical.
- Deployment today is Docker → Azure App Service, with Azure Database for MySQL reached over a Baltimore Cyber Trust-signed TLS connection (cert baked into the Docker image at `/app/certs/`). This entire cert-handling path is Azure-MySQL-specific and has no Supabase equivalent (Supabase's Postgres uses standard `sslmode=require`, no custom CA needed).
- `vercel.json` (added in a prior change) declares a `backend` service for FastAPI on Vercel — this design targets that: a stateless, serverless Python runtime with no local disk persistence and no long-lived process, which is the reason a direct-connection MySQL host doesn't work but a pooled Postgres host does.

## Goals / Non-Goals

**Goals:**
- The application's data (all tables, all rows, all relationships) ends up in Supabase Postgres, reachable from Vercel's serverless backend without exhausting Postgres' connection limit.
- The application code's *behavior* is unchanged — every `openspec/specs/*` requirement still holds; this is why `skip_specs: true` is set and no spec deltas exist for this change.
- Schema changes going forward are made through a real migration tool (Alembic), not ad-hoc `create_all` calls.
- A documented rollback path exists in case the cutover needs to be reverted.

**Non-Goals:**
- Not adopting Supabase Auth, Storage, Realtime, Edge Functions, or the `supabase-py` SDK. Supabase is used exclusively as a managed Postgres endpoint through SQLAlchemy.
- Not changing the JWT-based auth model, the schedule-generation algorithm, or any API contract.
- Not optimizing schema further (adding indexes, normalizing further) beyond what's needed for a faithful migration — that's separate future work, not blocked by this change.
- Not deciding *whether* to also deploy the backend on Vercel Services vs. keeping it elsewhere — that decision was made in a prior change (`vercel.json` already exists with a `backend` service). This change assumes that decision stands and makes the database compatible with it.

## Decisions

**Driver: `psycopg` (psycopg3) via SQLAlchemy's `postgresql+psycopg://` dialect.** Rejected `psycopg2` (the older, sync-only driver) since psycopg3 is the current recommendation for new SQLAlchemy/Postgres projects and has better serverless cold-start characteristics. Rejected `asyncpg` + an async SQLAlchemy engine — the app's routers are written with the sync `Session`/`get_db()` pattern throughout; switching to async is a much larger, unrelated refactor and isn't required to solve the "Vercel can't reach my DB" problem.

**Connection target: Supabase's connection pooler (Supavisor), transaction mode, not a direct connection.** Supabase's direct Postgres connection (port 5432) has a small, fixed connection limit meant for long-running servers; a serverless function that may cold-start many concurrent instances would exhaust it quickly. Supabase's pooler (port 6543, transaction mode) is designed exactly for this: many short-lived serverless connections multiplexed onto a small pool of real Postgres connections. Use the pooler connection string for the app's runtime `DATABASE_URL`; migrations (Alembic, task 2) should use the **direct** connection instead, since DDL and long-lived migration sessions don't play well with transaction-mode pooling (some session-level features are unavailable).

**SQLAlchemy engine config for serverless: `poolclass=NullPool` (or a small `pool_size`) instead of the current default pool + `pool_pre_ping=True`.** A serverless function process is short-lived; holding a SQLAlchemy connection pool across invocations doesn't help and can hold stale connections through cold starts. Combined with Supavisor already pooling underneath, the app-level pool should be minimal or disabled. `pool_pre_ping=True` can stay (cheap, avoids handing out a dead connection).

**Schema migration tool: adopt Alembic now.** It's already a listed dependency; this migration is exactly the moment a real, reviewable migration path pays for itself (translating a live schema to a new engine is much safer with generated, reviewable migration scripts than with `create_all`). Initialize Alembic against the *new* Supabase schema (autogenerate from the current models, since they're the source of truth), not by trying to replay MySQL's migration history (there isn't one).

**Data migration approach: SQLAlchemy-model-driven Python ETL script, not `pgloader` or a raw `mysqldump`/`pg_restore` pipe.** `pgloader` is the standard MySQL→Postgres tool and is a reasonable alternative, but given this schema is small (7 tables per `docs/DATABASE.md`), has no MySQL-specific types, and the project already has SQLAlchemy models for both read (MySQL) and write (Postgres) sides, a small Python script that reads rows via the existing models against the MySQL engine and inserts them via the existing models against the Postgres engine is easier to review, easier to add the English day-name transform to (see below), and doesn't require the team to learn a new tool. Recommend `pgloader` only as a fallback if the data volume turns out to be much larger than expected.

**Day-of-week values: rewrite Spanish → English during this same data migration, if `translate-site-to-english` hasn't already shipped.** That change (separate proposal) also needs to rewrite `course_schedules.day` from `Lunes`..`Sabado` to `Monday`..`Saturday`. Doing both transforms (engine migration + day-name rewrite) in one pass through the data avoids writing the row twice. If `translate-site-to-english` ships first against MySQL, this migration just carries the already-English values over unchanged — either order works, but doing them together is cheapest. Coordinate with whoever executes that change before running the data migration script.

**Keep the MySQL branch in `database.py` until cutover is verified, then remove it.** Don't delete `DB_ENGINE=mysql` support in the same commit that adds Postgres support — land Postgres support, run the migration, verify in a staging/preview environment, then remove MySQL support (and `PyMySQL` from requirements.txt) as a small follow-up. This keeps rollback cheap during the risky window.

## Risks / Trade-offs

- **[Risk] Connection exhaustion under real serverless concurrency if the pooler is misconfigured or bypassed.** → Mitigation: use the pooler connection string (port 6543) for the app, never the direct connection (5432); set `poolclass=NullPool`; load-test with concurrent requests against a Supabase free/preview project before cutting production over.
- **[Risk] Silent data loss or corruption during the one-time migration** (wrong type mapping, truncated strings, dropped foreign keys, auto-increment ID mismatches). → Mitigation: migrate into a staging Supabase project first; write a verification step that compares row counts and a checksum/sample of key columns per table between source (MySQL) and destination (Postgres) before ever pointing production traffic at it; keep the MySQL database intact and untouched (read-only migration) until the new database is verified in production for a full day/week.
- **[Risk] Downtime or write-loss during cutover** if writes continue to MySQL after the migration snapshot is taken. → Mitigation: put the app in a brief read-only or maintenance window for the cutover window, or do a final incremental sync of any rows changed between the initial snapshot and cutover (only necessary if the maintenance-window approach is unacceptable — see Open Questions).
- **[Risk] `ilike` behavior differences** between MySQL's emulated case-insensitivity and Postgres' native `ILIKE` (e.g. collation/locale differences for accented characters in subject names). → Mitigation: spot-check the three search endpoints (`/courses/search/subjects`, `/courses/search/teachers`, `/courses/search/locations`) against real migrated data before declaring the migration done.
- **[Trade-off] Alembic's initial migration is autogenerated from current models, not derived from MySQL's actual migration history** (which doesn't exist). This means Alembic's history starts fresh at this change — acceptable, since there was no prior migration tooling to preserve.
- **[Trade-off] Keeping the MySQL branch temporarily** means `backend/requirements.txt` carries both `PyMySQL` and `psycopg` for one release cycle — small, temporary bloat, worth it for a safe rollback window.

## Migration Plan

1. **Provision**: create a Supabase project (or reuse an existing one designated for this). Record the pooler connection string (port 6543, transaction mode) and the direct connection string (port 5432, for migrations).
2. **Schema**: add Alembic to the backend (`alembic init`), generate an initial migration from the current SQLAlchemy models, apply it to the new Supabase database via the **direct** connection. Verify the resulting schema matches `docs/DATABASE.md`'s entity list (or update that doc if anything drifted).
3. **Data**: run the ETL script (source: current MySQL via its existing engine; destination: new Supabase Postgres via the direct connection) into a staging Supabase project first. Verify row counts and spot-check data per table.
4. **Application changes**: add the `postgres`/`supabase` branch to `backend/app/database.py`, add `psycopg` to `requirements.txt`, wire `poolclass=NullPool` (or equivalent) for that branch. Keep the `mysql` branch as-is.
5. **Preview verification**: deploy the backend (Vercel preview deployment, or a staging environment) pointed at the staging Supabase project via the pooler connection string. Run the full manual/automated test pass (see `tasks.md`).
6. **Cutover**: re-run the data migration one final time against the production Supabase project (either during a short maintenance window, or with an incremental catch-up sync — see Open Questions), then repoint the production `DATABASE_URL`/`DB_*` env vars at production Supabase.
7. **Verify in production**: monitor error rates and the `/health-db` endpoint; keep MySQL untouched and reachable for a defined rollback window (e.g. one week).
8. **Cleanup** (separate, later task): once confident, remove the `mysql` branch from `database.py`, remove `PyMySQL` from `requirements.txt`, remove the `DB_SSL_CA`/cert-handling code, update `docs/DEPLOYMENT.md` and `docker-compose.yml` to drop the MySQL service, decommission the Azure MySQL instance.

**Rollback strategy**: at any point before step 8's cleanup, revert the `DB_ENGINE`/`DATABASE_URL` env vars to point back at Azure MySQL (unchanged and untouched throughout) and redeploy — the MySQL branch in `database.py` still exists and works. Rollback is only unavailable after step 8 removes it, which is why step 8 is intentionally a separate, later, low-urgency task gated on a confidence window.

## Open Questions

- **Is there real production data in the current MySQL database today, and how much (row counts per table)?** This determines whether a full maintenance-window cutover is acceptable or whether an incremental/zero-downtime sync is needed. Assumed "small enough for a maintenance window" for this plan (matches a small university-scheduling project's likely scale), but the executing agent should confirm actual row counts before committing to the cutover approach in step 6.
- **Who provisions the Supabase project and holds its credentials** (personal account, org account, which tier)? Not something this plan can decide — needs a human decision before task execution starts.
- **Does the backend actually get deployed on Vercel Services (per the existing `vercel.json`), or does it stay on a separate host (e.g. still containerized, just pointed at Supabase)?** Either way this migration's database work is the same; only the "why now" in the proposal assumes Vercel. If the backend ends up staying off Vercel, this migration is still worth doing for the connection-pooling and managed-Postgres benefits, just less urgent.
