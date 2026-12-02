## 1. Backend: no-auth mode

- [x] 1.1 In `backend/app/auth.py`, add `auth_disabled()` (reads `AUTH_DISABLED` at call time, true only for `"true"`, case-insensitive) and `LOCAL_USER_EMAIL = "local@agendau.local"`
- [x] 1.2 Add `get_or_create_local_user(db)`: look the profile up by email, otherwise insert it (`name="Local User"`, role `creator`, bcrypt hash of `secrets.token_urlsafe(32)`), handling `IntegrityError` by rolling back and re-querying
- [x] 1.3 Change `oauth2_scheme` to `auto_error=False`; in `get_current_user`, return `get_or_create_local_user(db)` when `auth_disabled()`, otherwise raise the existing 401 when `token is None` before calling `verify_token`
- [x] 1.4 Add the pure function `assert_auth_mode_is_safe(env, auth_disabled, database_url)`, which raises `RuntimeError` per the spec; call it in `backend/app/main.py` before creating the app, and log a warning when no-auth mode is on
- [x] 1.5 In `backend/app/routers/auth.py`, add a public `GET /auth/mode` → `{"auth_disabled": bool}`
- [x] 1.6 Make `PUT /auth/profile/password` and `DELETE /auth/profile` return `400` ("Not available when authentication is disabled") when `auth_disabled()`

## 2. Backend tests

- [x] 2.1 New `backend/tests/test_auth_mode.py` (importing `tests.test_database` first): `/auth/mode` returns false by default and true with `monkeypatch.setenv("AUTH_DISABLED", "true")`
- [x] 2.2 Test: no-auth mode allows a protected route and a creator-only route with no token; two calls create exactly one local profile
- [x] 2.3 Test: with no-auth mode off, a protected route without a token still returns 401 (regression check for `auto_error=False`)
- [x] 2.4 Test: password change and account deletion return 400 in no-auth mode
- [x] 2.5 Unit-test `assert_auth_mode_is_safe`: raises for `ENV=production`, raises for a Supabase pooler URL, passes for `ENV=local` + `postgresql://agendau@db:5432/agendau`, passes whenever `auth_disabled=False`
- [x] 2.6 Run `pytest -vv --cov=app` and confirm the whole suite passes

## 3. Frontend

- [x] 3.1 In `src/app/auth-context.tsx`, fetch `/auth/mode` on mount and expose `authDisabled`; when it is true, load `/auth/profile` without a token and set `user`; on error, fall back to `authDisabled=false`
- [x] 3.2 Make `src/app/login` and `src/app/signup` redirect to `/dashboard` when `authDisabled`
- [x] 3.3 In `src/components/navbar.tsx`, show a "Local mode" badge and hide logout when `authDisabled`
- [x] 3.4 In `src/app/profile`, hide the change-password and delete-account sections when `authDisabled`
- [x] 3.5 Run `npm run lint` and `npm run build`

## 4. Docker

- [x] 4.1 `docker-compose.yml`: replace the `mysql:8.0` `db` service with `postgres:17-alpine` (`POSTGRES_USER=agendau`, `POSTGRES_DB=agendau`, `POSTGRES_HOST_AUTH_METHOD=trust`, `pg_isready` healthcheck, `pg_data` volume, no published port)
- [x] 4.2 Backend service: `DB_ENGINE: postgres`, `DATABASE_URL: postgresql://agendau@db:5432/agendau`, `ENV: ${ENV:-local}`, `AUTH_DISABLED: ${AUTH_DISABLED:-true}`, a `SECRET_KEY` default, and the MySQL variables removed
- [x] 4.3 `docker-compose.dev.yml`: keep only the hot-reload commands and bind mounts (no `db` disable, no SQLite)
- [x] 4.4 Remove the MySQL-only `ARG`/`ENV` lines from `backend/Dockerfile`
- [x] 4.5 Verify that, with no `.env` present, `docker compose up --build` starts all three services healthy, that the dashboard opens with no login, and that a course can be created and a schedule generated
- [x] 4.6 Verify that `AUTH_DISABLED=false docker compose up` brings back the normal signup/login flow

## 5. Docs

- [x] 5.1 `.env.example`: split into a "Local Docker (zero-config)" section and a "Hosted (Vercel + Supabase)" section listing exactly the Vercel variables; document `AUTH_DISABLED` with its local-only warning
- [x] 5.2 `docs/DEPLOYMENT.md`: describe the two modes and the Vercel environment variables; replace the local MySQL instructions
- [x] 5.3 `AGENTS.md`: update the "Starting the project (Docker)" section and the environment variable table (`AUTH_DISABLED`, `DATABASE_URL`)
