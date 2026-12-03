# Design

## Context

See proposal.md (Why). Current state that shapes the approach:

- `ENV` is read with `os.getenv("ENV", "local")` in five places: `main.py` (four times), `auth.py::is_local_env` and `database.py`. The startup guards (`assert_auth_mode_is_safe`, `assert_secret_key_is_safe`) receive whatever that default produced.
- Production runs on Vercel Fluid Compute. Several function instances can serve traffic at the same time, so in-process state is not shared. Local Docker runs uvicorn with several workers. Both share one Postgres database (or SQLite in dev and tests).
- Traffic reaches the backend through a proxy. In Docker that is the Next.js `/backend` rewrite, and the backend port is not published. On Vercel it is the platform router. Both append the address they saw to `X-Forwarded-For`.
- The frontend already sends `Authorization: Bearer …` to `/generate-schedules` and maps `429` to `RATE_LIMITED_MESSAGE` (`frontend/src/lib/api-client.ts`).
- `create-admin` already exists in `app/cli.py`, and the local admin seed already exists.

## Goals / Non-Goals

**Goals:**
- Fail closed on configuration: a missing `ENV` stops startup instead of selecting local behaviour.
- Rate limits that hold across instances, with no new infrastructure (no Redis) and no new dependency.
- Keep every change small and individually testable.

**Non-Goals:**
- CAPTCHA, account lockout notifications, or exponential backoff.
- Changing password-strength rules.
- Enforcing anything about `FRONTEND_BIND`. That gets documentation only, as the user decided.

## Decisions

### 1. One validated `ENV` reader
Add `app/config.py` with `get_env() -> str`. It returns `local`, `production` or `test`, after lowercasing and trimming, and raises `RuntimeError` otherwise. Every current `os.getenv("ENV", "local")` call goes through it, including `database.py`, so that the CLI and Alembic fail the same way. `main.py` calls it first, at import time, so an unset `ENV` aborts startup before anything else runs.
- *Alternative:* default to `production`. It is safe, but someone running locally would hit the confusing "SECRET_KEY placeholder refused" error instead of a clear "set ENV" message, and the user asked for `ENV` to be mandatory.
- *Alternative:* accept any value and treat non-`local` as production. That hides typos such as `ENV=lcoal`. Rejected.

`alembic/env.py` already forces `ENV=test`. CI sets `ENV: "test"`, and `tests/test_database.py` sets it before importing `app`. Compose passes `ENV=${ENV:-local}`, and that compose-level default stays: compose is the documented local entry point, and the danger the review found was the code-level default.

### 2. Rate-limit store: a database table, `auth_attempts`
Columns: `id`, `scope` (`login_user`, `login_ip` or `signup_ip`), `key` (the normalized username or IP, up to 255 characters), `created_at` (UTC, indexed together with `scope` and `key`). One Alembic migration adds it. Locally, `create_all` also creates it through the model import.

Flow for login:
1. Count the rows for `(login_user, username)` and `(login_ip, ip)` inside the window.
2. If either count is at or over its limit, return `429`. The password is not checked.
3. Otherwise authenticate. On failure, insert one row for each scope.

Signup counts `(signup_ip, ip)` over 60 minutes and inserts one row for every attempt that passes the limit check, before any further processing. `Retry-After` is `oldest_in_window.created_at + window - now`, rounded up and at least 1.

Old rows are pruned opportunistically. On each insert, the code deletes rows older than 60 minutes (the longest window) for that scope and key, and with a 1-in-50 chance deletes all expired rows. This needs no cron job.
- *Alternative:* in-memory (slowapi or a dict). It is useless on Vercel, where each instance would have its own counter, and in multi-worker Docker. Rejected.
- *Alternative:* Redis or Upstash. That is new infrastructure, and the repository is about to be frozen. Rejected.
- Limits (5 per account per 15 min, 20 per IP per 15 min, 5 signups per IP per hour) are module constants in `app/rate_limit.py`, not environment variables, to keep things simple. Tests clear the table between cases.

### 3. Client IP = last `X-Forwarded-For` entry
Proxies append to the header, so the last entry was written by the closest trusted proxy. A client can only forge entries to its left. The code falls back to `request.client.host`. If the backend is ever exposed directly, the per-IP limit can be bypassed with a forged header, but the per-account limit still holds. This is documented in SELF_HOSTING.md.

### 4. Signup role
`assigned_role = UserRole.viewer`, always. The `count() == 0` query goes away, and with it the race. The CLI and the local seed are unchanged.

### 5. Generation auth and bounds
- Add `current_user: Profile = Depends(get_current_user)` to the endpoint. In no-auth mode it already resolves to the local creator.
- Express the bounds in Pydantic (`app/schemas/schedule.py`), so they fail with `422` before the handler or the database runs:
  - `Field(max_length=50)` on `profesores` and `codes`;
  - a `field_validator` on `preferencias` (12 keys at most, each key 100 characters at most);
  - a `field_validator` on `freetime` (6 days at most, 12 hours per day at most).

### 6. `schedule_data` size limit
Add a shared `field_validator` that runs `len(json.dumps(v, separators=(",", ":")).encode()) > 65536` and rejects with `422`. It sits in a small helper used by `SaveScheduleRequest` and the shared-schedule request schema. A real `ScheduleResponse` is about 3–6 KB, so 64 KiB leaves room to spare.

### 7. Bulk import errors
Change the `except Exception` branch to `logger.exception(...)` plus the fixed detail "Unexpected error while importing this row.". The `HTTPException` branch (the validation rules) keeps `e.detail`.

### 8. Dead code
Delete `app/routers/subjects.py`. It is not imported anywhere. `tests/test_subjects.py` tests `/courses/search/subjects`, which is mounted, so it stays.

## Risks / Trade-offs

- [Vercel lacks `ENV=production`, so the next deploy fails to start] → Before merging, check the Vercel project's environment variables (task 1.4). A failure to start is visible and immediate, which is better than running silently in local mode.
- [A per-account limit lets an attacker lock a known user out for 15 minutes] → This is accepted as the standard trade-off. The window is short and fixed, with no escalation.
- [An extra DB round-trip on every login and signup] → It is one indexed `COUNT` per scope, and small next to the cost of bcrypt.
- [Production needs the `auth_attempts` migration] → Run `backend/scripts/migrate_prod.sh upgrade` before or with the deploy. Until it runs, login returns `500`. The migration is additive, so it is safe to apply first.
- [The SQLite timezone handling of `created_at`] → Store naive UTC (`datetime.now(timezone.utc).replace(tzinfo=None)`) the same way on both engines, and compare using the same convention.
- [Existing tests assume the first signup is a creator, or call generation anonymously] → Update them to create creators directly in the DB (or through a helper) and to send a token.

## Migration Plan

1. Merge the code, including the migration.
2. Confirm `ENV=production` is set on Vercel (Production and Preview).
3. Run `backend/scripts/migrate_prod.sh check`, then `upgrade` (creates `auth_attempts`).
4. Deploy.

Rollback: redeploy the previous build. The `auth_attempts` table can stay, since old code ignores it, or be removed with `alembic downgrade -1`.
