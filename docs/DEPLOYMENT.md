# Deployment and Configuration

> Operational runbook. For architecture and system behavior, see
> [AGENTS.md](../AGENTS.md) and [`openspec/specs/`](../openspec/specs/).

## Modes at a glance

| | Local Docker | Hosted (Vercel + Supabase) |
|---|---|---|
| Database | `postgres:17-alpine` container (`pg_data` volume, trust auth, port not published) | Supabase Postgres via the transaction pooler (port 6543) |
| Auth | Disabled by default (`AUTH_DISABLED=true`): no signup/login, one local creator profile | Real JWT auth (`AUTH_DISABLED` unset) |
| Config | None: `docker compose up --build` runs with no `.env` | Vercel environment variables (below) |
| Schema | Alembic on every container start (`backend/entrypoint.sh` → `python -m app.db_upgrade`; old volumes are stamped, then upgraded) | Alembic (see "Production schema and Alembic") |

## Local Development

### Prerequisites

- **Docker 20+** and **Docker Compose 2+** installed
- **Git** configured
- (Optional) **Node.js 18+** and **Python 3.12** (uv installs it for you) if running services without Docker

### Starting with Docker (zero-config)

```bash
# No .env needed: every variable has an inline default in docker-compose.yml
docker compose up --build

# Frontend: http://localhost:3000   (the browser only talks to this port)
```

**What it does**:
- Next.js frontend on port 3000. It proxies `/backend/*` to the backend over the internal Docker network (`BACKEND_INTERNAL_URL`), so there is no CORS and no published backend port.
- FastAPI backend (internal port 8000) with `DB_ENGINE=postgres` and `DATABASE_URL=postgresql://agendau@db:5432/agendau`.
- Postgres 17 container. Data persists in the `pg_data` volume. The port is never published to the host.
- No-auth mode (`AUTH_DISABLED=true`): the dashboard opens with no login, every request acts as the auto-provisioned creator `local@agendau.local`, the navbar shows a "Local mode" badge, and password change / account deletion are refused with `400`. Use it on a personal machine only. The port is published on `127.0.0.1`; `FRONTEND_BIND=0.0.0.0` is allowed for personal use on a trusted network, but then everyone who reaches the port acts as the creator.

With `AUTH_DISABLED=false` (and `ENV=local`), an empty database is seeded with a default admin: username **`admin`**, password **`admin`** (stored as `admin@agendau.local`, role `creator`). The first login with that password locks the account to a forced "Set your own password" screen until it is changed. The new password must contain an uppercase letter and a digit, so the default can never be set again. The seed never runs outside `ENV=local`.

```bash
# Try the real signup/login flow locally (log in as admin / admin)
AUTH_DISABLED=false docker compose up --build

# Hot-reload for both services (same Postgres stack)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build

# Stop; add -v only if you also want to delete the local database (pg_data volume)
docker compose down
```

**`ENV` is required**: the backend refuses to start when `ENV` is unset or not one of `local`, `production`, `test`. There is no code default, so forgetting it on a server fails loudly instead of switching on the local admin seed, wildcard CORS and placeholder signing keys. Compose supplies `ENV=local`.

**Safety guard**: the backend refuses to start when `AUTH_DISABLED=true` and either `ENV` is not `local` or `DATABASE_URL` contains `supabase.co` / `supabase.com`. Forgetting to unset the flag on a hosted deployment makes the deploy fail instead of exposing an open admin API. The guard cannot detect a self-hosted server that sets `ENV=local`, so never use `AUTH_DISABLED` outside a personal machine.

**Migrating from the old local MySQL stack**: the previous local MySQL volume (`db_data`) is not migrated; local data is treated as disposable. Remove it with `docker volume rm <project>_db_data` if you want the space back.

### Starting without Docker (Optional)

#### Frontend

```bash
cd frontend
npm install
npm run dev
# Available at http://localhost:3000
```

#### Backend

```bash
cd backend
uv sync            # creates backend/.venv with Python 3.12 and all deps (install uv: https://docs.astral.sh/uv/)
export ENV=local   # DB_ENGINE defaults to sqlite (./data/dev.db). On Windows: set ENV=local
export SECRET_KEY=dev-secret-key-change-in-production
# Optional: skip login locally
# export AUTH_DISABLED=true
uv run uvicorn app.main:app --reload
# Available at http://localhost:8000
```

### Environment Variables (Development)

**Frontend** (`.env.local`, only when the backend is exposed directly):
```
NEXT_PUBLIC_API_URL=http://localhost:8000
```

**Backend** (`.env`, running without Docker):
```
ENV=local
DB_ENGINE=sqlite
SECRET_KEY=dev-secret-key-change-in-production
ALGORITHM=HS256
FRONTEND_URL=http://localhost:3000
```

See [`.env.example`](../.env.example) for the full list.

---

## Testing

### Backend

```bash
cd backend

# All tests with coverage
uv run pytest -vv --cov=app

# A specific file
uv run pytest tests/test_schedule.py -vv

# A specific test
uv run pytest tests/test_schedule.py::test_generate_no_conflict -vv
```

**Important note**: `tests/test_database.py` must be imported first in any test. It configures `ENV=test` and injects in-memory SQLite for `get_db()`.

```python
# In conftest.py or at top of test_*.py
from tests.test_database import TestingSessionLocal  # IMPORT FIRST
from app.database import get_db
from fastapi.testclient import TestClient

app.dependency_overrides[get_db] = lambda: TestingSessionLocal()
```

---

## Production (Vercel + Supabase)

The app is deployed on Vercel (frontend and backend as two services, see `vercel.json`) with Supabase Postgres as the database.

### Vercel environment variables

| Variable | Value |
|---|---|
| `ENV` | `production` (required: the backend does not start without a valid `ENV`) |
| `DB_ENGINE` | `postgres` |
| `DATABASE_URL` | Supabase **transaction pooler** connection string, port **6543** (`postgresql://postgres.<project-ref>:<password>@<pooler-host>:6543/postgres`) |
| `SECRET_KEY` | Long random secret used to sign JWTs. The backend refuses to start without one, or with a public placeholder such as `local-dev-not-secret` |
| `ALGORITHM` | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | e.g. `60` |
| `FRONTEND_URL` | Production frontend origin (CORS), e.g. `https://<your-domain>` |

- `NEXT_PUBLIC_API_URL` stays **unset**: the browser uses the same-origin `/backend` path, which `vercel.json` routes to the backend service (the backend also strips the `/backend` prefix itself, see `StripPathPrefixMiddleware`).
- `AUTH_DISABLED` must **never** be set on Vercel. The backend refuses to start if it is set with `ENV=production`.
- The backend uses `NullPool` with the pooler: a serverless process is short-lived and Supavisor already pools the real connections.

### Production schema and Alembic

Alembic manages the Supabase schema. Run it **from your own machine**, inside `backend/`, after `uv sync`, prefixing commands with `uv run`. It is never run on Vercel or in Docker.

`MIGRATION_DATABASE_URL` must **not** be the transaction pooler (port 6543), because DDL is not reliable there. Copy one of these from Supabase → **Connect**:
- **Session pooler** (pooler host, port **5432**): `postgresql://postgres.<project-ref>:<password>@aws-….pooler.supabase.com:5432/postgres`. Works over IPv4, so it is the easiest choice from WSL or most home networks.
- **Direct connection** (`db.<project-ref>.supabase.co:5432`): IPv6-only unless the IPv4 add-on is enabled, so it often fails from WSL with "Network is unreachable".

**Baseline (done 2026-12-02)**: the production schema was created outside Alembic, so it was stamped once with `alembic stamp head`. Supabase's `alembic_version` now holds `fbdfc6041a6d` (the initial schema). Only run `stamp` again on a **new** database whose tables were created without Alembic; otherwise `upgrade` would try to recreate existing tables.

```bash
cd backend
MIGRATION_DATABASE_URL=<session-pooler-url> uv run alembic current       # shows the applied revision
MIGRATION_DATABASE_URL=<session-pooler-url> uv run alembic upgrade head  # apply new migrations
```

To avoid pasting the URL in the shell, keep it in `backend/.env.migration` (gitignored by `.env.*`), as a single line `MIGRATION_DATABASE_URL='...'`, and pass it explicitly:

```bash
cd backend
uv run --env-file .env.migration alembic current
uv run --env-file .env.migration alembic upgrade head
```

Or use the wrapper script, which runs those same commands from any directory and never prints the URL:

```bash
backend/scripts/migrate_prod.sh check     # applied vs head, lists pending migrations
backend/scripts/migrate_prod.sh           # before -> upgrade head -> after
backend/scripts/migrate_prod.sh current   # applied revision only
```

Use this separate file rather than `backend/.env`: the app loads `backend/.env` automatically on startup, and a production URL must never end up in a local run.

#### Release: term-aware catalog (revisions `a7d4e2c91b30`, `b8e5f3d02c41`)

These revisions assign every course to term `2027-1`, create one subject per
course name, copy each course's teacher as the primary instructor of its
blocks, translate the remaining Spanish day names, make course codes unique
per term and enable row level security on `terms`, `subjects`,
`schedule_instructors` and `auth_attempts`. Course ids do not change.

The previous backend cannot create courses once `term_id` is required:
**do not create or edit courses between step 3 and step 4.**

1. **Back up.** Take a dump of the production database (Supabase dashboard →
   Database → Backups, or `pg_dump` 17+ / `supabase db dump` against the
   session pooler URL) and keep it outside the repository.
2. **Check.** `backend/scripts/migrate_prod.sh check` must list exactly the two
   pending revisions above on top of `3c1e9a7d2b4f`.
3. **Migrate.** `backend/scripts/migrate_prod.sh` (upgrade head).
4. **Deploy** the backend, then the frontend.
5. **Verify** (Supabase SQL editor or MCP):
   ```sql
   select count(*) from courses;                         -- 47
   select count(*) from course_schedules;                -- 58
   select count(*) from course_schedules
    where day not in ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'); -- 0
   select code, is_active from terms;                    -- 2027-1 | true
   select relname, relrowsecurity from pg_class
    where relname in ('terms','subjects','schedule_instructors','auth_attempts');  -- all true
   ```
   The anonymous data API (`/rest/v1/terms` with the publishable key) must
   return no rows.

**Rollback**, from the least to the most drastic:
- Redeploy the previous backend and frontend builds. The old backend still
  reads the migrated schema; only course creation fails.
- Downgrade: `cd backend && uv run --env-file .env.migration alembic downgrade 3c1e9a7d2b4f`.
  It refuses when more than one term exists. Day names stay in English.
- Restore the dump from step 1.

The steps were rehearsed on 2026-12-04 against a PostgreSQL copy built from
the production rows (catalog tables copied as-is, profiles and schedule
snapshots replaced by placeholders): upgrade, verification, downgrade and
upgrade again, plus API reads and schedule generation on the migrated copy.

### Catalog import from a snapshot (operator runbook)

Loads a term's offering into the catalog from a snapshot JSON (openspec change
`add-siga-ingestion`). AgendaU does not read any university's registrar: each
installation builds its own snapshot (an export, a converted spreadsheet, a
script of its own) following the format documented in
`backend/app/catalog_snapshot.py`; `backend/tests/fixtures/sample_snapshot.json`
is a complete example. Keep snapshots outside the repository.

**Once per database:** apply the pending revisions (`d4b7e1f90a52`, table
`catalog_publications`; `e5c2a8f41d63`, subject details and keywords;
`f6d3b9a52e74`, program elective lists; `a1c4e7f20b85`, study plans) with
`backend/scripts/migrate_prod.sh check` and then
`backend/scripts/migrate_prod.sh`, after a backup.

**Subject details (optional).** A snapshot may also carry descriptive data
(openspec change `add-course-metadata`): `areas[].name` (the area's label) and
a `subjects` list keyed by `area` + `catalog_number` with any of `credits`
(0–60), `description`, `attributes` (list), `prerequisites` (text, shown for
information only) and `prerequisite_codes` (catalog codes the text names, so
the app links them exactly). A field you leave out keeps what is stored; a
field you give replaces the catalog value but never a description a course
admin edited in the app. Entries for codes without groups in the snapshot are
reported as warnings and ignored. Revert restores the previous details too.

**1. Review**

```bash
cd backend
uv run python -m app.catalog_publish validate /path/to/snapshot.json
```

Errors (areas marked failed or pending, duplicate class numbers, malformed
values, blocks without a group, area counts that disagree) refuse
publication. Warnings (a block whose end is not after its start, a day without
time, a group without meetings) are stored "to be determined".

**2. Back up production** (Supabase dashboard → Database → Backups, or
`pg_dump` 17+ against the session pooler URL) and keep the dump outside the
repository.

**3. Dry run, then publish**

```bash
backend/scripts/catalog_prod.sh publish /path/to/snapshot.json --dry-run
backend/scripts/catalog_prod.sh publish /path/to/snapshot.json
```

Locally (Docker stack or a backend run with its own `DATABASE_URL`) use
`uv run python -m app.catalog_publish publish ...` instead. The publisher
shows new / changed / unchanged / disappearing groups and new subjects and
teachers, then waits for you to type `publish`. If more than 20 % of the
term's active groups would stop being offered, it also asks you to type
`drop <n>`. It applies everything in one transaction, keeps existing ids,
marks disappeared groups inactive (comments stay), creates the term inactive
if it is new (it never switches the active term), and records the run.
Publishing the same snapshot again changes nothing. Existing subjects and
teachers keep their spelling when it matches the snapshot ignoring case and
accents.

**4. Verify:** `backend/scripts/catalog_prod.sh runs --term 2027-1`, then in the
app list the term's catalog and generate a schedule with an imported subject.

**Revert:** `backend/scripts/catalog_prod.sh revert --term 2027-1` undoes the
last live publication of the term (type `revert`). New groups are removed,
unless they already have comments, in which case they stay inactive. Changed
groups get their previous data back. For anything worse, restore the dump
from step 2.

### Program elective lists (operator runbook)

Which subjects count as electives for each academic program is curriculum data
each university publishes its own way (openspec change `add-elective-explorer`).
Prepare one JSON file per program from your study plans; the format is
documented in `backend/app/schemas/program.py` and
`backend/tests/fixtures/sample_program.json` is a complete example:

```json
{"code": "ING-SIS", "name": "Systems Engineering", "version": "2026 plan",
 "categories": [{"name": "Professional electives", "required_credits": 12,
                 "codes": ["ING20", "ADM10"]}]}
```

Codes are subject catalog codes (area + catalog number, as in the catalog
snapshot), so publish the term's catalog first. Import as a creator; importing
again replaces the program's whole list:

```bash
curl -X PUT "$API/programs/ING-SIS" -H "Authorization: Bearer $TOKEN" \
     -H "Content-Type: application/json" --data @ing-sis.json
```

The answer lists `unknown_codes` (not in the catalog; skipped, the rest is
imported). `GET /programs` shows what is loaded; `DELETE /programs/{code}`
removes a program. **Apply revision `f6d3b9a52e74`** (tables `programs`,
`program_electives`) before the first import.

**Privacy.** The files hold no student data. A student's program, passed
subjects (codes only, never grades), missing credits and interests are kept in
their browser (`localStorage`, cleared with "Clear my data") and sent only in
the body of `POST /electives/recommend` and `/electives/combinations`; the
backend does not store or log those bodies. Without a list for the chosen
program, students see every fitting subject with a notice that eligibility is
not verified.

### Study plans (operator runbook)

Stores each program's study plan (pensum) per plan version, e.g. the plan in
force for students who enrolled in 2024-1 and the one from 2025-1 (openspec
change `add-curricula`). Prepare one JSON file per program and version from
your own plan documents and keep it **outside the repository** (for example in
`tools/curricula/`, which is gitignored). The format is documented in
`backend/app/schemas/curriculum.py`; `backend/tests/fixtures/sample_curriculum.json`
is a complete example:

```json
{"program_code": "ENG-INF", "program_name": "Informatics Engineering", "version": "2025-1",
 "total_credits": 181,
 "semesters": [
   {"number": 1, "credit_limit": 16, "items": [
     {"name": "Differential calculus", "credits": 3, "category": "Science"}]},
   {"number": 2, "items": [
     {"name": "Integral calculus", "credits": 3, "prerequisites": ["Differential calculus"]},
     {"name": "Elective", "kind": "elective", "credits": 2}]}]}
```

- `credit_limit` is the most credits that may be combined in the semester;
  omitted, it is the sum of its items. Items over the limit reject the file.
- `kind` is `subject` (default), `elective` or `emphasis` (slots, never matched
  to the catalog).
- `prerequisites` (earlier semesters) and `corequisites` (same or earlier) name
  other items of the plan, ignoring case, accents and extra spaces; a name that
  matches no item or several (e.g. a repeated "Elective") rejects the file.
  Anything else ("60% of the credits approved") goes in `requirement`.
- Subjects are matched to the catalog by `catalog_code` or, without one, by a
  name that exactly one catalog subject has. Publish the term's catalog first.

Validate (prints the report and saves nothing), then import; importing the
same program code and version again replaces the plan:

```bash
cd backend
ENV=local uv run python -m app.curriculum_import validate ../tools/curricula/eng-inf-2025-1.json
ENV=local uv run python -m app.curriculum_import import   ../tools/curricula/eng-inf-2025-1.json
# Docker: docker compose exec backend python -m app.curriculum_import import /path/in/container.json
```

Against production, use the wrapper (same credentials file as
`migrate_prod.sh`, never printed):

```bash
backend/scripts/curricula_prod.sh validate tools/curricula/eng-inf-2025-1.json
backend/scripts/curricula_prod.sh import   tools/curricula/eng-inf-2025-1.json
```

The report lists the items not in the catalog (add their `catalog_code` and
re-import), names shared by several catalog subjects, and the declared total
when it differs from the items' sum (the plan is still stored). Creators can
also import over HTTP with `PUT /curricula/{program_code}/{version}` (same body,
same report); `GET /curricula` lists the plans, `GET /curricula/{program_code}/{version}`
returns one in full and `DELETE` removes it. **Apply revision `a1c4e7f20b85`**
(tables `curricula`, `curriculum_semesters`, `curriculum_items`) before the
first import. The files hold no student data.

### Self-hosting with Docker

`docker compose up --build` is the local stack and is no-auth by default. To run it on your own server with real login (`ENV=production`, `AUTH_DISABLED=false`, your own `SECRET_KEY`, HTTPS in front of port 3000, optional external database), follow the step-by-step guide in [SELF_HOSTING.md](./SELF_HOSTING.md). It also lists every environment variable and the known gaps.

---

## Database

### SQLite (backend without Docker)

```bash
# File is created at ./data/dev.db (default when DB_ENGINE is unset)
# Tests use SQLite in-memory (ENV=test)
cp ./data/dev.db ./data/dev.db.backup   # backup
cp ./data/dev.db.backup ./data/dev.db   # restore
```

### Local Postgres (Docker)

```bash
docker compose exec db psql -U agendau -d agendau            # psql shell
docker compose exec db pg_dump -U agendau agendau > backup.sql
docker compose exec -T db psql -U agendau agendau < backup.sql
```

### Supabase Postgres (production)

Use the Supabase dashboard SQL editor or `psql` with the direct connection string. Schema changes go through Alembic (see "Production schema and Alembic").

---

## Monitoring and Logging

```bash
# Local Docker
docker compose logs -f backend
docker compose logs -f frontend
```

Production logs are in the Vercel project dashboard (Logs tab).

---

## Troubleshooting

### Frontend cannot find Backend

**Symptom**: Browser console errors "CORS" or "Failed to fetch"

**Cause**: Incorrect `NEXT_PUBLIC_API_URL`

**Solution**:
- Docker and Vercel: leave `NEXT_PUBLIC_API_URL` empty so the `/backend` proxy is used
- Without Docker: `NEXT_PUBLIC_API_URL=http://localhost:8000`
- It is inlined at build time: rebuild after changing it

### Backend does not start: `AUTH_DISABLED=true is only allowed when ENV=local`

**Cause**: the safety guard. `AUTH_DISABLED=true` was set with `ENV` other than `local`, or with a Supabase `DATABASE_URL`.

**Solution**: unset `AUTH_DISABLED` (hosted) or use `ENV=local` with a local database.

### Backend does not connect to Postgres

**Symptom**: `connection refused` or `DATABASE_URL must be set when DB_ENGINE=postgres`

**Solution**:
```bash
# Local Docker: is the db service healthy?
docker compose ps
docker compose logs db

# Hosted: DATABASE_URL must be the pooler URL (port 6543)
```

### Tests fail with "database locked"

**Symptom**: `sqlite3.OperationalError: database is locked`

**Cause**: multiple processes using the same SQLite file

**Solution**: tests already use in-memory SQLite (`ENV=test`); make sure no other process uses the same DB file.

---

## Checklists

### Before Deploying to Production

- [ ] Vercel environment variables set exactly as in the table above
- [ ] `ENV=production` is set (exact value; the backend refuses to start otherwise)
- [ ] `AUTH_DISABLED` is NOT set
- [ ] Strong `SECRET_KEY` (32+ random characters)
- [ ] `DATABASE_URL` uses the pooler (port 6543)
- [ ] New migrations applied: `backend/scripts/migrate_prod.sh` (production is already baselined at `fbdfc6041a6d`; `3c1e9a7d2b4f` adds `auth_attempts`, required by login/signup rate limiting)
- [ ] Correct CORS origin (`FRONTEND_URL`)
- [ ] Tests pass: `uv run pytest -vv --cov=app`
- [ ] Frontend lint and build pass: `npm run lint && npm run build`

### After Deploying

- [ ] URLs accessible without CORS errors
- [ ] Login works: register user, obtain token
- [ ] `GET /backend/auth/mode` returns `{"auth_disabled": false}`
- [ ] Schedule generation works without errors
- [ ] Excel download works
