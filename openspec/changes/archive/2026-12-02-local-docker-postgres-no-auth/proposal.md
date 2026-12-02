## Why

AgendaU needs to run in two clearly separate modes:

1. **Hosted (Vercel + Supabase)**: the public deployment. It uses real authentication and Supabase Postgres through the pooler. It must keep working exactly as it does today.
2. **Local Docker**: anyone who clones the repo should be able to run `docker compose up --build` and start loading courses and generating schedules right away. That means no `.env` to fill in, no database credentials to manage, and no signup or login.

Today the local Docker stack still runs MySQL. It needs a `.env` with database users and passwords plus a `SECRET_KEY`, and it forces the user through signup and login before they can do anything. That friction gets in the way of the main use case for a local run, which is trying out the schedule generator.

## What Changes

- **Local Docker uses Postgres instead of MySQL.** `docker-compose.yml` replaces the `mysql:8.0` service with a `postgres` service that Compose creates and manages. Credentials are fixed and internal. The database is only reachable on the internal Docker network and its port is never published. Data lives in a named volume, and tables are created automatically on startup through the existing `ENV=local` `create_all` path. The backend connects through the existing `DB_ENGINE=postgres` + `DATABASE_URL` branch, so no new database code path is added.
- **Zero-config local run.** Every variable the local stack needs has an inline default in Compose, so `docker compose up --build` works without a `.env` file.
- **New no-auth mode (`AUTH_DISABLED=true`)**, which the local Docker stack turns on by default:
  - Every protected request resolves to one auto-provisioned local profile with the `creator` role, whether or not a token is sent.
  - A new public endpoint, `GET /auth/mode`, returns `{"auth_disabled": bool}` so the frontend can tell which mode it is in.
  - The frontend skips the login and signup flows, treats the user as logged in, shows a "Local mode" indicator, and hides the logout, change-password and delete-account actions.
  - `PUT /auth/profile/password` and `DELETE /auth/profile` are refused while the mode is on, because there is no real account behind them.
- **Fail-closed safety guard.** The backend refuses to start when `AUTH_DISABLED=true` is set and either `ENV` is not `local`, or `DATABASE_URL` points at a Supabase host. A hosted deployment cannot run without authentication, even by accident.
- **Hosted mode is unchanged.** Vercel keeps `ENV=production`, `DB_ENGINE=postgres` and the Supabase pooler `DATABASE_URL`. `AUTH_DISABLED` is not set there, and the default is `false`.
- `docker-compose.dev.yml` becomes a hot-reload-only override on top of the same local Postgres stack instead of switching to SQLite.
- `.env.example`, `docs/DEPLOYMENT.md` and `AGENTS.md` are updated to document the two modes and the exact environment variables Vercel needs.

## Non-goals

- No changes to Supabase. Its schema and data stay as they are, Supabase Auth is not adopted, and no row-level security policies are added.
- No changes to `ENV=test`, which stays SQLite in-memory, or to `DB_ENGINE=sqlite` for running `uvicorn` outside Docker.
- The `mysql` branch stays in `backend/app/database.py`, along with `PyMySQL` and the `DB_SSL_CA` logic. Removing them is the cleanup phase (task 8) of `migrate-mysql-to-supabase`. This change only removes MySQL from Docker Compose.
- No multi-user support in no-auth mode. It is single-user by design.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `auth`: adds an opt-in, local-only no-auth mode (`AUTH_DISABLED`) with an auto-provisioned creator profile, a public auth-mode discovery endpoint, and a startup guard that blocks the mode outside local environments.

## Impact

- **Backend**: `app/auth.py` (bypass in `get_current_user`, startup guard), `app/routers/auth.py` (`GET /auth/mode`, refusals on password change and account deletion), `app/main.py` (calls the guard at startup), new tests.
- **Frontend**: `src/app/auth-context.tsx` (mode discovery and auto-login), `src/app/login` and `src/app/signup` (redirect when the mode is on), `src/components/navbar.tsx` and `src/app/profile` (hide account actions, show the "Local mode" badge).
- **Infra**: `docker-compose.yml` (MySQL replaced by Postgres, inline defaults), `docker-compose.dev.yml` (hot-reload only), `backend/Dockerfile` (drops the unused MySQL build args).
- **Docs**: `.env.example`, `docs/DEPLOYMENT.md`, `AGENTS.md` (startup section).
- **Breaking for local Docker users**: data in the existing local MySQL volume (`db_data`) is not migrated. Local data is treated as disposable. The hosted deployment is not affected.
