## Why

The login and signup pages are the generic card forms the project started with. They do not look like the landing page, which tells the product's story with class blocks dropping into a weekly calendar. Signup also asks for everything at once on one screen. The owner picked concept A ("Drop into your week") from the design exploration on the Artifact canvas "AgendaU — Login & Signup concepts": every completed signup step drops a block into a week preview, and a weak password "clashes" until it passes.

## What Changes

- New shared auth layout: value copy and form on the left, a decorative week preview (Mon–Sat, 7–14) on the right, with a status pill like the landing hero's. A segmented control links `/login` and `/signup`.
- `/login`: same fields (email, password) and behavior, new layout. The week preview shows a dimmed sample week and the status "your week is waiting".
- `/signup`: a 4-step wizard: name → email → password → about you (optional, skippable). Each completed step drops a minimal block into the week (a check icon plus a fixed label: Name, Email, Locked, About/Free). Blocks never show user-typed text, so long names or emails cannot overflow. While the password fails the strength rule, its block shows a red "Clash". The account is created only when the wizard finishes.
- Client-side checks mirror the backend `ProfileCreate` rules (name word length, email format, password 6+ chars / uppercase / digit, bio ≤255) so users see problems before submitting. Backend errors are still shown, and "Email is already registered" sends the user back to the email step.
- `AuthContext.signup` accepts an optional `bio` and sends it (the endpoint already accepts it).
- Out of scope: backend changes, social login, password reset, a dark-only redesign.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- None. `POST /auth/signup` and `/auth/login` behave as `openspec/specs/auth/spec.md` already describes; the optional `bio` is already part of that requirement. `.openspec.yaml` sets `skip_specs: true`.

## Impact

- **Frontend only**: new `frontend/src/components/auth/` (layout, week preview, wizard); rewritten `frontend/src/app/login/page.tsx` and `frontend/src/app/signup/page.tsx`; small edit to `frontend/src/app/auth-context.tsx` (`signup` takes `bio`); keyframes in `globals.css`.
- No backend, database, API or dependency changes.
