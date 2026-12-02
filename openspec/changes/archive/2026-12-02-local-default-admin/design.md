## Context

- `local-docker-postgres-no-auth` added no-auth mode and `GET /auth/mode`. The frontend exposes `authDisabled` from `AuthProvider`.
- Profiles have no "must change password" column. Adding one would need an Alembic migration on Supabase, whose `alembic_version` table is currently empty.
- The bcrypt password check costs about 100 ms, so it cannot run on every request.

## Decisions

### 1. "Must change" is derived, then carried in the JWT
At login, after the password is verified, `must_change = user.email == DEFAULT_ADMIN_EMAIL and form_password == DEFAULT_ADMIN_PASSWORD`. No extra bcrypt call is needed, because the login has already proven the submitted password matches the hash. If `must_change` is true, the token gets the `pwd_change_required: true` claim.
- *Why*: no schema change, no per-request bcrypt, and it naturally becomes false once the hash changes.
- *Alternative rejected*: a `must_change_password` column, which needs an Alembic migration and a stamp on production for a local-only feature.

### 2. Two auth dependencies
`get_current_user` keeps its name and now rejects tokens that carry the claim (403). A new `get_current_user_allow_pending_password` accepts them and is used only by `GET /auth/profile` and `PUT /auth/profile/password`. Both share one private resolver. The flag is exposed on the profile object through a non-column class attribute, `Profile.must_change_password = False`, which is set per instance from the claim, so `ProfileResponseWithDates` can serialize it.

### 3. Seeding at import time in `main.py`, after `create_all`
The seed is guarded by `ENV == "local" and not auth_disabled()`. It inserts only when `count() == 0`. If parallel workers race, the unique-email `IntegrityError` is caught and rolled back. The `admin` password does not meet the signup strength rule on purpose: the hash is set directly, and the rule only applies to user-submitted passwords.

### 4. Login alias in the handler
`username.strip().lower() == "admin"` is mapped to `DEFAULT_ADMIN_EMAIL` only when `ENV=local`.

### 5. Frontend
- `login()` reads `must_change_password` from the response.
- `checkAuth()` reads it from `/auth/profile`.
- The user object gets `mustChangePassword`.
- `ProtectedRoute` and the login redirect send such a user to `/change-password`. That is a standalone page with current, new, and confirm fields. After a successful change it calls `login(user.email, newPassword)` to get a clean token, then goes to `/dashboard`.
- `changePassword` sends `old_password` / `new_password`, which fixes the pre-existing 422.
- In no-auth mode, the navbar omits the Users link and `/admin/users` redirects to `/dashboard`.

## Risks / Trade-offs

- **[A local auth-mode instance exposed to a network has admin/admin until first login]** → Mitigation: seeding happens only with `ENV=local`, and the Compose backend port is not published. The docs state that `ENV=local` is for a personal machine.
- **[An old token issued before the change stays valid until it expires]** → It still carries the claim, so it stays locked to profile and password-change only. Harmless.
