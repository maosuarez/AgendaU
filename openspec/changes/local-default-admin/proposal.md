## Why

Two problems showed up when the owner tested the local Docker modes from `local-docker-postgres-no-auth`:

1. **No-auth mode shows a Users page that has no purpose.** There is only one local profile, so user management is meaningless there.
2. **Local mode with auth (`AUTH_DISABLED=false`) has no easy way to become admin.** Today the first person to sign up becomes `creator`, which forces you through a signup before you can load courses. The owner wants a known default admin, `admin` / `admin`, for local runs. Because a default password must never stay in place, the user has to replace it on the first login.

## What Changes

- **Hide user management in no-auth mode.** The navbar does not show the Users link when `authDisabled`, and visiting `/admin/users` in that mode redirects to `/dashboard`.
- **Seed a default local admin.** At startup, if `ENV=local`, auth is enabled, and the `profiles` table is empty, the backend creates `admin@agendau.local` with the password `admin` and the role `creator`. It never seeds in any other environment, so hosted Vercel + Supabase is unaffected.
- **Login alias.** With `ENV=local`, the username `admin` (case-insensitive) on `POST /auth/login` logs in as `admin@agendau.local`.
- **Forced password change on first login.**
  - Logging in as the seeded admin while its password is still the default issues a JWT with a `pwd_change_required` claim. The login response also includes `"must_change_password": true`.
  - While the claim is present, every protected route returns `403` ("Password change required"). The only exceptions are `GET /auth/profile` (which reports `must_change_password: true`) and `PUT /auth/profile/password`.
  - The frontend sends that user to a forced change-password screen and logs in again with the new password.
  - The new password must meet the usual strength rule (uppercase + digit), so the user can never set the default `admin` again. That makes the change one-time.
- **Fix a pre-existing bug.** The frontend sent `{oldPassword, newPassword}` to `PUT /auth/profile/password`, but the API expects `old_password` / `new_password`, so every password change from the profile page failed with 422.

## Non-goals

- No database schema change. "Must change password" is derived from whether the seeded admin's hash still matches the default, and it travels in the JWT. No column is added, so Supabase does not need a migration.
- No default admin, alias, or seeding in hosted environments. There, the existing "first signup becomes creator" rule stays as is.
- No general "force password reset" feature for other users.

## Capabilities

### Modified Capabilities
- `auth`: adds local default-admin seeding, the `admin` login alias, and a forced password change after a default-credential login.

## Impact

- **Backend**: `app/auth.py` (claim handling, a dependency that allows a pending password change), `app/routers/auth.py` (login alias and claim, `must_change_password` in login and profile responses), `app/main.py` (startup seed), `app/schemas/token_data.py`, tests.
- **Frontend**: `src/app/auth-context.tsx` (`mustChangePassword`, payload fix), `src/components/protected-route.tsx` (redirect to the forced change screen), new `src/app/change-password/page.tsx`, `src/components/navbar.tsx` and `src/app/admin/users/page.tsx` (hidden in no-auth mode), and `src/app/login/page.tsx` (accepts `admin` as the username in local mode).
- **Docs**: `.env.example`, `docs/DEPLOYMENT.md`, `AGENTS.md` (the local auth mode's default credentials).
