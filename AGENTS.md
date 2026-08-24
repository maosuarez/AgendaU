# AGENTS.md — schedule-maker (monorepo)

University schedule generator. Monorepo with two services:
- `frontend/` → Next.js (App Router, TS, shadcn/ui, Tailwind, Radix). Port 3000.
- `backend/`  → FastAPI (Python 3.11, SQLAlchemy, Pydantic, numpy). Port 8000.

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
# Development — hot-reload + SQLite (recommended for getting started)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build

# Production / full stack with MySQL
docker compose up --build
```

Frontend: http://localhost:3000 · Backend: http://localhost:8000 · API docs: http://localhost:8000/docs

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
- **KEY**: `NEXT_PUBLIC_API_URL` is inlined at build-time and runs in the client's BROWSER. NEVER use a Docker service name (`backend:8000`) — the browser cannot resolve it. Use `http://localhost:8000` locally.
- **Auth** (`src/app/auth-context.tsx`): JWT in localStorage, roles `creator`|`viewer`. `ProtectedRoute` redirects unauthenticated users.
- **Main Flow**: `ScheduleGenerator` → `POST /courses/generate` → `ScheduleDisplay` (schedule matrix, pagination, Excel export).
- **Settings** (`src/app/settings-context.tsx`): theme, colors, font, density, accessibility — applied via CSS custom properties on `<html>`.
- **UI** (`src/components/ui/`): shadcn/ui primitives. Do not edit directly; compose them.

## backend/ — FastAPI

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload     # dev :8000
pytest -vv --cov=app              # tests with coverage
pytest tests/test_schedule.py -vv # a single file
```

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
- rest → MySQL via PyMySQL using `DB_USER/DB_PASS/DB_HOST/DB_PORT/DB_NAME`

**SSL Note**: SSL is opt-in via `DB_SSL_CA`. If the variable is empty or the file does not exist, MySQL connects without SSL (works in local Docker without cert). For providers requiring a cert, define `DB_SSL_CA=/path/to/cert.pem`.

### Auth

Roles in `Profile.role`: `creator` (write) and `viewer` (read-only).
- Protected routes: depend on `get_current_user`
- Creator-only routes: depend on `get_current_creator`
(Both in `app/auth.py`)

### Generation Algorithm (`app/routers/schedule.py`)

`ScheduleGenerator` class. Represents schedules as 12×6 numpy matrices (rows = hours 7–18, cols = Mon–Sat). Course code = cell value; 0 = free. Conflict = any non-zero cell in both matrices. Freetime forces cells to 0.

### Tests

`tests/test_database.py` **must be imported before** `app.main` in any test — it sets `ENV=test` and overrides `get_db` with SQLite StaticPool.
All fixtures must use `TestingSessionLocal` from that module.

### Key Environment Variables

| Var | Default | Notes |
|---|---|---|
| `ENV` | `local` | Controls DB engine + CORS + auto-create tables |
| `DB_ENGINE` | `mysql` | `sqlite` for local dev |
| `SECRET_KEY` | — | Required in production to sign JWTs |
| `ALGORITHM` | `HS256` | JWT algorithm |
| `FRONTEND_URL` | `http://localhost:3000` | CORS origin in non-local environments |
| `DB_SSL_CA` | `` (empty) | Path to MySQL SSL cert; empty = no SSL |

## Working Principles

- Small, verifiable, and reversible changes.
- Simplicity over cleverness. Explicit trade-offs.
- Document architectural decisions in `docs/`.
- Behavior changes go through an OpenSpec change (`openspec/changes/`) before being implemented; the specs in `openspec/specs/` are updated upon archiving.
