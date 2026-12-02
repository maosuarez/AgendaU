## Context

- `backend/app/database.py` already has a `DB_ENGINE=postgres` branch that reads `DATABASE_URL`, forces the psycopg3 driver, and uses `NullPool`. It was built for Supabase but works against any Postgres.
- The Supabase project `agendau` already holds the production schema and data (profiles, teachers, courses, course_schedules, and so on). Its `alembic_version` table exists but is empty.
- `docker-compose.yml` runs MySQL and needs `.env` values for DB credentials and `SECRET_KEY`. `docker-compose.dev.yml` disables MySQL and switches to SQLite.
- Auth is handled by `get_current_user` / `get_current_creator` in `backend/app/auth.py`, which use `OAuth2PasswordBearer` (missing token → automatic 401). On the frontend, `AuthProvider` (`src/app/auth-context.tsx`) keeps the JWT in localStorage, and `ProtectedRoute` redirects to `/login` when there is no user.

## Goals / Non-Goals

**Goals:**
- Running `docker compose up --build` with no `.env` brings up frontend, backend and Postgres, and the user can load courses and generate schedules with no login.
- It is impossible, at startup, to run no-auth mode against Supabase or with `ENV` other than `local`.
- Hosted Vercel + Supabase behavior stays identical.

**Non-Goals:**
- Removing the MySQL code path from `database.py` (owned by `migrate-mysql-to-supabase`).
- Multi-user use of no-auth mode, and migrating existing local MySQL data.

## Decisions

### 1. Local DB through the existing `DB_ENGINE=postgres` branch
Compose sets `DB_ENGINE=postgres` and `DATABASE_URL=postgresql://agendau@db:5432/agendau`. No new engine branch is added.
- *Trade-off*: the branch uses `NullPool`, so each request opens a fresh connection. Against a container on the same Docker network that costs about a millisecond, which is acceptable for a single local user. Adding a pooled variant would mean more code for no real gain.
- *Alternative rejected*: a separate `DB_ENGINE=local-postgres` branch. It duplicates the URL handling just to change the pool type.

### 2. Postgres container with `POSTGRES_HOST_AUTH_METHOD=trust`
The `db` service uses `postgres:17-alpine` (the same major version as Supabase), `POSTGRES_USER=agendau`, `POSTGRES_DB=agendau` and trust auth, so there is no password to manage. The port is **not** published to the host and the service is only on `horarios-net`. A `pg_isready` healthcheck gates the backend, and data persists in the `pg_data` volume.
- *Trade-off*: anything on the internal Docker network can connect without a password. That is acceptable because only the backend container is on that network and nothing is exposed.
- *Alternative rejected*: a fixed throwaway password. It adds nothing on an unexposed network and contradicts the "no credentials" goal.

### 3. Schema creation
`ENV=local` already runs `Base.metadata.create_all` in `main.py`, and `entrypoint.sh` runs it too. That is enough for a local DB, so Alembic is not run in Compose. Alembic stays the tool for the hosted Supabase schema.

### 4. No-auth bypass lives inside `get_current_user`
- `oauth2_scheme` becomes `OAuth2PasswordBearer(tokenUrl="auth/login", auto_error=False)`. When `token is None` and auth is enabled, `get_current_user` raises the same 401 itself, so normal-mode behavior and the OpenAPI "Authorize" button stay the same.
- `get_current_user` checks `auth_disabled()`, which reads `os.getenv("AUTH_DISABLED")` on each call so tests can toggle it with `monkeypatch.setenv`. When it is on, the function calls `get_or_create_local_user(db)` and returns that profile, so `get_current_creator` keeps working unchanged because the profile is a creator.
- `get_or_create_local_user` looks the profile up by the fixed email. If it is missing, it inserts it with a bcrypt hash of `secrets.token_urlsafe(32)` (which nobody knows, so the account cannot be logged into). If a concurrent request inserts it first, the unique-email `IntegrityError` is caught and the existing row is re-queried.
- *Alternative rejected*: overriding dependencies via `app.dependency_overrides` in `main.py`. It is invisible from the auth module and easy to miss in review.

### 5. Fail-closed startup guard
`assert_auth_mode_is_safe(env, auth_disabled, database_url)` is a pure function in `app/auth.py`, called at import time in `main.py` before the app is built. It raises `RuntimeError` if `auth_disabled` is set and (`env != "local"` or `"supabase.co"`/`"supabase.com"` appears in `database_url`). Because it is a pure function, it can be unit-tested directly without reloading modules. On Vercel (`ENV=production`), forgetting to unset the flag makes the deploy fail instead of exposing an open admin API.

### 6. Frontend discovery
`AuthProvider` calls `GET /auth/mode` on mount and exposes `authDisabled: boolean`.
- If the mode is on, it fetches `/auth/profile` with no token and sets `user`, so `ProtectedRoute` lets the user through with no change to that component.
- `/login` and `/signup` redirect to `/dashboard` when `authDisabled`.
- The navbar shows a small "Local mode" badge and hides logout. The profile page hides the change-password and delete-account sections.
- If `/auth/mode` fails (old backend, network error), the provider falls back to `authDisabled=false` and today's flow.

### 7. Compose layout
- `docker-compose.yml`: the full local stack (db + backend + frontend) with inline defaults, e.g. `ENV: ${ENV:-local}`, `AUTH_DISABLED: ${AUTH_DISABLED:-true}`, and `SECRET_KEY: ${SECRET_KEY:-local-dev-not-secret}`. The `SECRET_KEY` default is needed because `create_access_token` still requires a key if someone sets `AUTH_DISABLED=false` locally to test real auth.
- `docker-compose.dev.yml`: only adds hot-reload commands and bind mounts. It no longer disables `db` or switches to SQLite.
- The MySQL-only build args are dropped from `backend/Dockerfile`, since they were baking empty env values into the image.

## Risks / Trade-offs

- **[Someone sets `AUTH_DISABLED=true` on a self-hosted non-Supabase server with `ENV=local`]** → The guard cannot detect that. Mitigation: `.env.example` and `docs/DEPLOYMENT.md` state that `ENV=local` and `AUTH_DISABLED` are for a personal machine only, and the backend logs a loud warning at startup whenever no-auth mode is on.
- **[Local MySQL data loss]** → Existing local Docker users lose their local MySQL data on switching. Local data is disposable, and this is noted in the proposal and in the docs.
- **[`ENV=local` CORS is `*`]** → This is already the case today, and the backend port is not published by Compose. No change.

## Migration Plan

1. Merge. Vercel is untouched (no new variables required; `AUTH_DISABLED` defaults to off).
2. Local users run `docker compose down` and then `docker compose up --build`. Optionally, `docker volume rm <project>_db_data` removes the old MySQL volume.
3. Rollback: revert the commit. Nothing in the hosted environment depends on this change.

## Open Questions

- None blocking. The Supabase `alembic_version` table being empty is out of scope here but should be fixed with `alembic stamp head` before any future Alembic migration runs against production (tracked in `migrate-mysql-to-supabase`).
