# Proposal

## Why

A security review (2026-12-03) found that the backend fails open in several ways. If `ENV` is left unset it behaves as `local`, which turns on the admin/admin seed, wildcard CORS, the debug route and acceptance of placeholder signing keys. The first account created through signup becomes creator. Login and signup accept unlimited attempts. Schedule generation is public and its input has no size limits, and saved or shared schedules accept JSON of any size. The bulk import echoes raw exception text. The repository is about to be frozen, so these gaps should be closed now: each one becomes a trap for whoever self-hosts the project next.

## What Changes

- **BREAKING** (operators): the backend refuses to start unless `ENV` is set explicitly to `local`, `production` or `test`. There is no implicit default any more. Docker Compose keeps passing `ENV=local`, CI passes `ENV=test`, and Vercel must have `ENV=production`.
- **BREAKING** (operators): signup always creates a `viewer`. The first creator on a server comes from the operator CLI (`create-admin`). Locally, it comes from the seeded admin (`ENV=local`) or the no-auth local creator.
- Login is rate-limited. Failed attempts are counted per account email and per client IP. Over the limit, the endpoint answers `429 Too Many Requests` with `Retry-After`, without checking the password.
- Signup is rate-limited per client IP, also with `429` and `Retry-After`.
- **BREAKING** (API): `POST /generate-schedules` requires authentication, the same as every other user route. No-auth mode still resolves to the local creator. Its input is bounded: at most 12 subjects per request, at most 50 professors and 50 codes per subject, and at most 100 characters per subject name.
- `schedule_data` on saved and shared schedules is limited to 64 KiB of serialized JSON. A larger body gets `422`.
- The bulk import reports an unexpected per-row failure as a generic message and logs the real exception server-side, instead of returning `str(e)`.
- The unused, never-mounted router `backend/app/routers/subjects.py` is removed.
- Documentation update only, with no behavior change: the compose file, `.env.example` and the deployment docs explain more clearly that no-auth mode with `FRONTEND_BIND=0.0.0.0` gives everyone on the network creator access. That combination stays allowed, by design, for personal use.

Out of scope, accepted as-is: token revocation on password change (the 30-minute expiry is enough), `404` for an unknown share recipient, and `allowedDevOrigins: ["*"]` (dev only).

## Capabilities

### New Capabilities
- `auth-rate-limiting`: limits on login and signup attempts. This covers the attempt windows, the keys (account email, client IP), how the client IP is resolved, and the `429` response contract.

### Modified Capabilities
- `auth`: signup no longer promotes the first user to creator. Startup requires an explicit, known `ENV`.
- `schedule-generation`: the generate endpoint requires authentication and bounds its input sizes.
- `saved-schedules`: the saved `schedule_data` has a size limit.
- `shared-schedules`: the shared `schedule_data` has a size limit.
- `courses`: errors from an unexpected bulk-import row are generic, and the real exception is not exposed.

## Impact

- **Backend:**
  - `app/main.py`, `app/auth.py`, `app/database.py`: read `ENV` through one validated helper.
  - `app/routers/auth.py`: signup role, rate limiting.
  - New `app/rate_limit.py` and `app/models/auth_attempt.py`, plus an Alembic migration that adds the `auth_attempts` table.
  - `app/routers/schedule.py` and `app/schemas/schedule.py`: auth and size bounds.
  - `app/schemas/saved_schedule.py` and `shared_schedule.py`: payload size limit.
  - `app/routers/courses.py`: generic error message in the bulk import.
  - Delete `app/routers/subjects.py`.
- **Tests:** new tests for every behavior above. Existing tests that depend on the first signup becoming creator, or on calling generation anonymously, are updated.
- **Ops:**
  - Production needs `backend/scripts/migrate_prod.sh upgrade` to create `auth_attempts`.
  - Vercel must have `ENV=production`; confirm this before deploying.
  - Self-hosters must run `create-admin` to get their first creator.
- **Docs:** `docs/DEPLOYMENT.md`, `docs/SELF_HOSTING.md` (remove known gap #2, add the `ENV` requirement), `.env.example`, comments in `docker-compose.yml`, `AGENTS.md` (`ENV` no longer defaults to `local`).
- **Frontend:** no code change expected. It already sends the Bearer token to `/generate-schedules` and already maps `429` to a rate-limited message.
