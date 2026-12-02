## 1. Backend

- [x] 1.1 `app/auth.py`: add the `DEFAULT_ADMIN_EMAIL` and `DEFAULT_ADMIN_PASSWORD` constants and `seed_default_admin(db)` (local + auth enabled + empty profiles only, `IntegrityError`-safe)
- [x] 1.2 `TokenData` gets `pwd_change_required: bool = False`, and `verify_token` reads the claim; add the shared resolver, have `get_current_user` reject the claim with 403, and add `get_current_user_allow_pending_password`
- [x] 1.3 `Profile.must_change_password = False` (class attribute, not a column); add `must_change_password: bool = False` to `ProfileResponseWithDates` and `Token`
- [x] 1.4 `routers/auth.py` login: map the `admin` alias when `ENV=local`, add the claim and `must_change_password` to the response; `GET /auth/profile` and `PUT /auth/profile/password` use the allow-pending dependency
- [x] 1.5 `main.py`: call `seed_default_admin` after `create_all`
- [x] 1.6 Tests in `tests/test_default_admin.py`: seeding rules, the alias in local only, the forced-change lock (403 on a creator route, 200 on profile), the unlock after the change, and a 422 when changing back to `admin`; then run the full suite

## 2. Frontend

- [x] 2.1 `auth-context.tsx`: add `mustChangePassword` to the user from the login and profile responses; `changePassword` sends `old_password` / `new_password`
- [x] 2.2 New `src/app/change-password/page.tsx` (forced screen); `ProtectedRoute` and the login page redirect there when `mustChangePassword`
- [x] 2.3 Navbar hides the Users link (desktop + mobile) when `authDisabled`; `/admin/users` redirects to `/dashboard` when `authDisabled`
- [x] 2.4 Login page: allow the username `admin` (the field must not force `type="email"` validation that blocks it)
- [x] 2.5 `npm run lint` and `npm run build`

## 3. Docs

- [x] 3.1 Document the local auth-mode default credentials (`admin` / `admin`, forced change) in `.env.example`, `docs/DEPLOYMENT.md`, `AGENTS.md`

## 4. Verification

- [ ] 4.1 Manual: `AUTH_DISABLED=false docker compose up --build` on a fresh volume, log in as `admin` / `admin`, change the password, create a course
- [ ] 4.2 Manual: in no-auth mode, the Users link is gone and `/admin/users` redirects
