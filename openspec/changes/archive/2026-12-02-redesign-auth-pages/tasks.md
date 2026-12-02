# Tasks

## 1. Shared pieces

- [x] 1.1 Add `frontend/src/components/auth/week-preview.tsx` (decorative Mon–Sat × 7–14 grid, ghost "drop here" targets, minimal check blocks, clash state, status pill) using theme tokens.
- [x] 1.2 Add `frontend/src/components/auth/auth-layout.tsx` (navbar, two-column grid, Log in / Sign up switch, preview on `lg+`).
- [x] 1.3 Add drop/shake keyframes to `globals.css`.

## 2. Pages

- [x] 2.1 Rewrite `/login` on `AuthLayout` with the dimmed sample week. Keep redirect when logged in or in no-auth mode.
- [x] 2.2 Rewrite `/signup` as the 4-step wizard with client-side checks mirroring `ProfileCreate`; create the account on finish/skip; map "Email is already registered" back to step 2.
- [x] 2.3 `AuthContext.signup(email, password, name, bio?)` sends `bio` and surfaces the backend `detail` message.

## 3. Verification

- [x] 3.1 `npm run lint` and `npx tsc --noEmit` pass in `frontend/`.
- [x] 3.2 `npm run build` succeeds.
- [x] 3.3 Manual check with `AUTH_DISABLED=false docker compose up --build`: walk the wizard (weak password shows "Clash", skip shows "Free"), sign up with an existing email (returns to step 2), log in; repeat in dark and high-contrast themes.
