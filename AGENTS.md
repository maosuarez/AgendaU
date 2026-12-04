# AGENTS.md — schedule-maker (monorepo)

University schedule generator. Monorepo with two services:
- `frontend/` → Next.js (App Router, TS, shadcn/ui, Tailwind, Radix). Port 3000.
- `backend/`  → FastAPI (Python 3.12, SQLAlchemy, Pydantic). Port 8000.

## What it is and for whom

A web platform that allows university students to generate and visualize
all possible conflict-free schedule combinations, based on their
desired courses and time availability. It automates a combinatorial optimization problem (sections × professors × schedules) that is tedious and error-prone when done manually.

- **Viewers** (students): search for courses, generate and save schedule combinations, comment, download in Excel.
- **Creators** (course administrators): load and maintain the catalog of courses/professors/sections/schedules (individually or in bulk), and manage users.

## Source of Truth: OpenSpec

This project uses [OpenSpec](https://github.com/Fission-AI/OpenSpec) as the structured source of truth about what the system does and how changes are proposed/approved.

- `openspec/specs/` — capabilities specifications (auth, courses, schedule generation, saved/shared schedules, comments). Read them before touching that capability; they describe the required behavior in Requirement/Scenario format.
- `openspec/changes/` — proposed changes in progress (proposal/design/tasks/delta specs). Before implementing a new feature or modifying an existing one, create or review a change here (`/opsx:propose`, `/opsx:apply`, `/opsx:archive`).
- `openspec/config.yaml` — project context (stack, conventions) that is automatically injected when creating OpenSpec artifacts.
- `docs/` — non-behavioral reference documentation: `ARCHITECTURE.md` (structure, patterns), `DATABASE.md` (schema/ER), `TECHNOLOGIES.md` (stack, rationale), `DEPLOYMENT.md` (runbook). There is no `API.md`/`CONTEXT.md`: that content now lives in `openspec/specs/` (behavior) and this file (business context, conventions). The specs rule if there is a conflict.

## Starting the project (Docker)

```bash
# Local full stack: frontend + backend + Postgres. Needs NO .env file.
# Runs in no-auth mode by default (AUTH_DISABLED=true): no signup/login, one local creator profile.
docker compose up --build

# Same stack with hot-reload for frontend and backend
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build

# Try the real signup/login flow locally. An empty DB gets admin / admin
# (forced password change on first login; seeded only with ENV=local).
AUTH_DISABLED=false docker compose up --build
```

Frontend: http://localhost:3000 (the only published port). The browser reaches the backend through the frontend's `/backend` proxy (`BACKEND_INTERNAL_URL`); the backend and Postgres are only on the internal Docker network. Data lives in the `pg_data` volume. `AUTH_DISABLED` is for a personal machine only: the backend refuses to start with it unless `ENV=local` and the database is not Supabase. Hosted (Vercel + Supabase) variables are listed in `docs/DEPLOYMENT.md`; `AUTH_DISABLED` must never be set there.

## frontend/ — Next.js

```bash
cd frontend
npm install
npm run dev    # dev server :3000
npm run build  # production build
npm run lint   # ESLint
```

### Frontend Architecture

- App Router under `src/app/`, components in `src/components/`, utilities in `src/lib/`.
- **Providers** (`src/app/providers.tsx`): `AuthProvider` wraps `SettingsProvider`. Both use React Context and save state in `localStorage`.
- **API**: all fetch requests go through `src/lib/api-client.ts::getApiUrl` which prepends `NEXT_PUBLIC_API_URL`. The JWT token is manually attached as a `Bearer` header.
- **KEY**: `NEXT_PUBLIC_API_URL` is inlined at build-time and runs in the client's BROWSER. NEVER use a Docker service name (`backend:8000`) — the browser cannot resolve it. In Docker leave it empty (same-origin `/backend` proxy); use `http://localhost:8000` only when running the backend directly without Docker.
- **Auth** (`src/app/auth-context.tsx`): JWT in localStorage, roles `creator`|`viewer`. `ProtectedRoute` redirects unauthenticated users.
- **Main Flow**: `ScheduleGenerator` → `POST /generate-schedules` → `ScheduleDisplay` (week drawn from exact `blocks`, falling back to `schedule_matrix` for old saved schedules; pagination, Excel export).
- **Settings** (`src/app/settings-context.tsx`): theme, colors, font, density, accessibility — applied via CSS custom properties on `<html>`.
- **UI** (`src/components/ui/`): shadcn/ui primitives. Do not edit directly; compose them.

## backend/ — FastAPI

```bash
cd backend
uv sync                                  # creates .venv (Python 3.12 from .python-version) with app + dev deps
uv run uvicorn app.main:app --reload     # dev :8000
uv run pytest -vv --cov=app              # tests with coverage
uv run pytest tests/test_schedule.py -vv # a single file
uv add <pkg>   /   uv add --dev <pkg>    # add a runtime / dev dependency (updates pyproject.toml + uv.lock)
```

Dependencies are managed with [uv](https://docs.astral.sh/uv/): `backend/pyproject.toml` declares direct dependencies and `backend/uv.lock` pins everything. Commit both. There is no `requirements.txt`; Vercel, Docker, and CI all install from `uv.lock`.

### Backend Architecture

| Layer | Location | Role |
|---|---|---|
| Models | `app/models/` | SQLAlchemy ORM — table definitions |
| Schemas | `app/schemas/` | Pydantic — request/response shapes |
| Routers | `app/routers/` | FastAPI Handlers (business logic here too) |
| Auth | `app/auth.py` | JWT creation/verification + FastAPI dependencies |
| Database | `app/database.py` | Engine selection + `get_db` provider |

### Engine selection (`app/database.py`, at import-time)

- `ENV=test` → SQLite in-memory (always, regardless of `DB_ENGINE`)
- `DB_ENGINE=sqlite` → SQLite file at `SQLITE_PATH` (default `./data/dev.db`)
- `DB_ENGINE=postgres` → PostgreSQL via psycopg3 using `DATABASE_URL` (Supabase pooler in production, the Compose `db` service locally), `NullPool`
- any other value → startup error

**Default**: `DB_ENGINE` defaults to `sqlite`. `ENV` has **no** default: the backend refuses to start unless it is `local`, `production` or `test` (`app/config.py::get_env`), so a local run needs `ENV=local uv run uvicorn app.main:app` (plus `SECRET_KEY` when login is on).

### Auth

Roles in `Profile.role`: `creator` (write) and `viewer` (read-only). Signup always creates a `viewer`; the first creator comes from `app.cli create-admin` (or the local admin seed).

Login and signup are rate-limited (`app/rate_limit.py`, table `auth_attempts`): `429` + `Retry-After` after 5 failed logins per account or 20 per IP in 15 min, and 5 signups per IP per hour. Disabled in no-auth mode.

- Protected routes: depend on `get_current_user`
- Creator-only routes: depend on `get_current_creator`
(Both in `app/auth.py`)

**No-auth mode** (`AUTH_DISABLED=true`, local Docker default): `get_current_user` resolves every request to one auto-provisioned creator profile (`local@agendau.local`), `GET /auth/mode` tells the frontend which mode is active, and password change / account deletion return 400. `AUTH_DISABLED` is read at call time. `assert_auth_mode_is_safe` (called from `main.py`) aborts startup when it is set with `ENV != local` or a Supabase `DATABASE_URL`.

### Generation Algorithm (`app/scheduling/` + `app/routers/schedule.py`)

Meetings are dated time intervals: English weekday (Monday–Sunday), `[start, end)` in minutes, optional date range (none = whole term). Two meetings conflict when they share a weekday, their times overlap and their date ranges share a date of that weekday; meetings without day/time ("to be determined") never conflict. Each subject contributes one group per component (LEC, LAB…), honouring stored links. A 5-minute weekly bitmask rejects most pairs before the exact check. Freetime (English weekday → hours 0–23) blocks whole hours. The router (`ScheduleGenerator`) loads term-scoped active groups, applies the per-component professor/code union filter and returns the weekly grid (at least 07:00–19:00 × Mon–Sat, growing to fit) plus `blocks` and `notices`.

### Tests

`tests/test_database.py` **must be imported before** `app.main` in any test — it sets `ENV=test` and overrides `get_db` with SQLite StaticPool.
All fixtures must use `TestingSessionLocal` from that module.

### Key Environment Variables

| Var | Default | Notes |
|---|---|---|
| `ENV` | — (required) | `local` / `production` / `test`; startup fails otherwise. Controls CORS + auto-create tables (`test` forces SQLite in-memory) |
| `AUTH_DISABLED` | unset (`true` in docker-compose.yml) | Local no-auth mode. NEVER set in production |
| `DB_ENGINE` | `sqlite` | `sqlite` or `postgres` (compose and Vercel use `postgres`) |
| `DATABASE_URL` | — | Required when `DB_ENGINE=postgres` (Supabase pooler, port 6543, in production) |
| `SECRET_KEY` | — | Signs JWTs. With login on, startup fails if missing, or (outside `ENV=local`) if it is a public placeholder |
| `ALGORITHM` | `HS256` | JWT algorithm |
| `FRONTEND_URL` | `http://localhost:3000` | CORS origin in non-local environments |
| `FRONTEND_BIND` | `127.0.0.1` | Compose only: host address the frontend port is published on (`0.0.0.0` to expose it) |

Catalog import: each installation loads its own university's offering as a snapshot JSON (format in `app/catalog_snapshot.py`); `python -m app.catalog_publish validate|publish|runs|revert` validates and publishes it (diff, typed confirmation, one transaction, revertible). Against production use `backend/scripts/catalog_prod.sh`. Runbook: `docs/DEPLOYMENT.md` → "Catalog import from a snapshot". The project ships no scraper for any university; `tools/` is gitignored for local helpers.

Operator CLI (admin bootstrap, password reset): `docker compose exec backend python -m app.cli create-admin --email <email>` / `reset-password --email <email>`. Migrations in the container: `docker compose exec backend alembic upgrade head`.

## Working Principles

- Small, verifiable, and reversible changes.
- Simplicity over cleverness. Explicit trade-offs.
- Document architectural decisions in `docs/`.
- Behavior changes go through an OpenSpec change (`openspec/changes/`) before being implemented; the specs in `openspec/specs/` are updated upon archiving.
