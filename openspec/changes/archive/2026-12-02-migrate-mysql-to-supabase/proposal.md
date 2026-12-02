## Why

AgendaU's production database today is MySQL (Azure Database for MySQL, per `docs/DEPLOYMENT.md`), reached from a long-running Docker container. The project is moving its deployment target to Vercel (see the existing `vercel.json` and its `backend` service), but Vercel does not host or provide a native persistent database reachable the way this MySQL instance is today — the backend needs a database it can reach as a normal network service from short-lived, stateless serverless functions. Supabase (managed PostgreSQL, with a connection pooler purpose-built for serverless) is the target: it solves the reachability problem and is a natural fit for a project already adopting Vercel's serverless model.

## What Changes

- **BREAKING**: Replace the MySQL engine (`PyMySQL` driver, `mysql+pymysql://` URL) with PostgreSQL (Supabase-hosted), reached via a `psycopg` driver over Supabase's connection pooler (transaction mode, port 6543) rather than a direct connection, to survive serverless concurrency.
- Add a new `DB_ENGINE=postgres` (or `supabase`) branch to `backend/app/database.py`'s engine-selection logic, alongside the existing `sqlite` (dev/test, unchanged) and `mysql` (kept temporarily for rollback, removed once the migration is verified) branches.
- Introduce Alembic for schema migrations (`alembic` is already listed in `backend/requirements.txt` but not wired up — this change is the natural point to actually adopt it) instead of the current "no migrations, `Base.metadata.create_all` in dev/test only" approach, since a real production schema now needs a repeatable, reviewable migration path.
- One-time data migration: export the existing MySQL data and load it into the new Supabase Postgres database, translating MySQL-specific schema/types to Postgres equivalents.
- Remove MySQL/Azure-specific plumbing once cut over: `PyMySQL` dependency, the `DB_SSL_CA` / Baltimore Cyber Trust cert logic in `database.py`, and the corresponding `docs/DEPLOYMENT.md` Azure MySQL sections (replaced with Supabase setup instructions).
- Update `backend/requirements.txt`: remove `PyMySQL`, add `psycopg[binary]` (or `psycopg2-binary`), wire up `alembic`.
- Update `.env.example`, `docker-compose.yml`, and Vercel environment variable documentation for the new connection string shape.
- Out of scope: adopting Supabase Auth, Storage, Realtime, or the Supabase client SDK. This change treats Supabase purely as a managed Postgres host reached through SQLAlchemy — the app's existing custom JWT auth is unchanged. Also out of scope: any change to `ENV=test` (stays SQLite in-memory) or `DB_ENGINE=sqlite` (stays as today, for non-Docker local dev).

## Capabilities

### New Capabilities
- None. This is an infrastructure/persistence-layer change; the system's externally observable behavior (API contracts, validation rules, response shapes) is unchanged. No new user-facing capability is introduced.

### Modified Capabilities
- None. Every capability in `openspec/specs/` (auth, courses, schedule-generation, saved-schedules, shared-schedules, comments) keeps its documented behavior — only where the data is stored and how the connection is established change. `.openspec.yaml` for this change sets `skip_specs: true` accordingly.

## Impact

- **Backend**: `backend/app/database.py` (engine selection), `backend/requirements.txt` (driver swap), `backend/app/models/*.py` (review for any MySQL-specific column types — none found in the current schema, so likely no changes needed, but must be verified per-model), new `backend/alembic/` migration environment.
- **Config/secrets**: `SECRET_KEY`/`ALGORITHM` unaffected; new `DATABASE_URL` (or `DB_HOST`/`DB_USER`/etc. equivalents) pointing at Supabase's pooler, new Supabase project credentials. `DB_SSL_CA` becomes unnecessary (Supabase connections use `sslmode=require` without a custom CA bundle).
- **Deployment docs**: `docs/DEPLOYMENT.md` (Azure MySQL sections → Supabase setup), `.env.example`, `docker-compose.yml` (the `mysql` service and its Azure-cert volume mount become optional/removed once cutover is confirmed).
- **Data**: every existing row in `profiles`, `teachers`, `courses`, `course_schedules`, `comments`, `saved_schedules`, `shared_schedules` (or whatever the current production data set is) needs to be migrated intact, including foreign key relationships and any auto-increment ID continuity that other systems might depend on.
- **Coordination with `translate-site-to-english`**: that change also needs to rewrite `course_schedules.day` values (Spanish → English). See this change's `design.md` for the recommended sequencing (do the day-value rewrite as part of this migration's data transform step, not as a separate pass).
