# Tasks

## 1. Mandatory ENV

- [x] 1.1 Add `backend/app/config.py::get_env()` (accepts `local`/`production`/`test`, trims + lowercases, raises `RuntimeError` naming accepted values otherwise)
- [x] 1.2 Replace every `os.getenv("ENV", ...)` in `app/main.py`, `app/auth.py` (`is_local_env`) and `app/database.py` with `get_env()`; call it first in `main.py` so startup aborts before anything else
- [x] 1.3 Tests: unset / blank / unknown `ENV` raise; each accepted value passes (unit-test `get_env` with monkeypatched env)
- [x] 1.4 Verify the Vercel project has `ENV=production` for Production (and Preview if used); report to the user if it is missing — do not change Vercel env without asking

## 2. Signup always viewer

- [x] 2.1 `app/routers/auth.py::signup`: always assign `UserRole.viewer`, remove the first-user count; update the docstring
- [x] 2.2 Update tests that relied on the first signup becoming creator (create creators directly in the DB / via helper); add test "signup on empty DB → viewer" and "role in body ignored"

## 3. Auth rate limiting

- [x] 3.1 Add model `app/models/auth_attempt.py` (`id`, `scope`, `key`, `created_at` naive UTC, composite index on `scope, key, created_at`) and register it in `app/models/__init__.py`
- [x] 3.2 Add Alembic migration creating `auth_attempts` (with downgrade)
- [x] 3.3 Add `app/rate_limit.py`: constants (login 5/user/15 min, 20/IP/15 min; signup 5/IP/60 min), `client_ip(request)` (last `X-Forwarded-For` entry, else peer), `check(db, scope, key, limit, window)` returning retry-after seconds or None, `record(db, scope, key)` with opportunistic pruning; no-op when `AUTH_DISABLED=true`
- [x] 3.4 Wire into `POST /auth/login`: check both scopes before password verification → `429` + `Retry-After` + fixed detail; record both scopes on failure only
- [x] 3.5 Wire into `POST /auth/signup`: check `signup_ip` before any DB validation → `429`; record every attempt that passes the check
- [x] 3.6 Tests: per-user block after 5 failures (even with correct password), window expiry (manipulate `created_at`), other account unaffected, per-IP block after 20, signup block on 6th, `Retry-After` positive int, identical 429 for known/unknown user, last-XFF-entry resolution, no-auth mode never limits; autouse fixture clears `auth_attempts`

## 4. Schedule generation hardening

- [x] 4.1 Add `Depends(get_current_user)` to `POST /generate-schedules`
- [x] 4.2 Add bounds in `app/schemas/schedule.py`: ≤12 subjects, subject name ≤100 chars, ≤50 profesores, ≤50 codes, freetime ≤6 days and ≤12 hours/day
- [x] 4.3 Update existing generation tests to send a token; add tests: 401 without token, served in no-auth mode, 422 on 13 subjects / 51 codes, 12-subject request accepted

## 5. schedule_data size limit

- [x] 5.1 Add a shared 64 KiB compact-JSON size validator and apply it to `schedule_data` in `SaveScheduleRequest` and the shared-schedule request schema
- [x] 5.2 Tests: oversized payload → 422 and nothing stored, for both endpoints; normal payload still accepted

## 6. Bulk import errors and dead code

- [x] 6.1 `app/routers/courses.py::bulk_create_courses`: unexpected-exception branch logs with `logger.exception` and reports "Unexpected error while importing this row."
- [x] 6.2 Test: force an unexpected exception for one row (monkeypatch `_build_course`) → generic detail, exception text absent, other rows created
- [x] 6.3 Delete `backend/app/routers/subjects.py` and confirm nothing imports it; also remove the schemas only it (or nothing) used: `schemas/teacher.py` (imported a non-existent `Course`), `CourseRowSubject`, `FreeTime`, the duplicate `FilteredCourses` and `ConfigDict` class in `schemas/course.py`, and `ProfileBase`/`LoginRequest`/`Profile` in `schemas/profile.py`

## 7. Documentation

- [x] 7.1 Clarify the no-auth + `FRONTEND_BIND=0.0.0.0` warning in `docker-compose.yml` comments, `.env.example` and `docs/DEPLOYMENT.md` (allowed by design for personal use; everyone on the network becomes creator)
- [x] 7.2 Document mandatory `ENV` in `AGENTS.md` (env table + "bare uvicorn" note), `.env.example`, `docs/DEPLOYMENT.md`, `docs/SELF_HOSTING.md`
- [x] 7.3 `docs/SELF_HOSTING.md`: remove known gap #2, state that the first creator comes from `create-admin`; document rate limits and the "backend must sit behind the proxy for per-IP limits" assumption; note the `auth_attempts` migration
- [x] 7.4 `docs/DATABASE.md`: add the `auth_attempts` table

## 8. Verification

- [x] 8.1 `cd backend && uv run pytest -q` passes
- [x] 8.2 `cd frontend && npm run lint` and `npm run build` pass
- [x] 8.3 `openspec validate harden-auth-and-api-limits --strict` passes

## Workflow follow-up

- Archive the change with spec sync (`/opsx:archive harden-auth-and-api-limits`)
- Commit everything (including the earlier `improve-mobile-week-views` archive) via the commit-orchestrator agent, on a feature branch merged into `main` as in previous changes
- Production: run `backend/scripts/migrate_prod.sh check` then `upgrade` before deploying
