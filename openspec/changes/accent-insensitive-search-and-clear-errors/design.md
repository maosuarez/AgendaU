## Context

The search must work on SQLite (dev/tests) and PostgreSQL (Docker, Supabase). Errors should be specific enough to act on and must not help an attacker.

## Decisions

### Accent folding in Python, not SQL
- **Chosen**: query the distinct values (`GROUP BY subject`, `DISTINCT location`, teacher names), fold with `unicodedata.normalize("NFD")` + drop combining marks + `casefold()`, filter, then cut to 20.
- **Rejected**: Postgres `unaccent` (needs an extension and a migration, doesn't exist in SQLite, so tests would not cover it); a stored folded column (needs a migration and backfill, and must stay in sync on every write).
- **Trade-off**: each keystroke reads every distinct value. At university-catalog size (hundreds of rows) that is negligible. If the catalog grows to tens of thousands of rows, switch to a stored folded column with an index.

### Error policy lives in one frontend helper
The backend already writes safe, user-facing `detail` strings for 4xx. `apiErrorMessage` shows them, formats 422 lists, and replaces anything 5xx with a generic message, so a future backend bug that puts internals in a 500 detail still can't reach the user. Screens pass a fallback that names the action ("Couldn't save the course.") and per-status overrides where the screen knows better (login 401, creator-only 403).

### Account enumeration
- Login: same status, same message, and (new) the same bcrypt cost for an unknown email and a wrong password.
- Signup and schedule sharing do reveal whether an email is registered. Kept on purpose for usability (owner's decision). Rate limiting would be the mitigation if abuse appears; it is out of scope here.

### Login message wording
The backend keeps `"Invalid credentials"` (spec'd, tested). The frontend shows "Incorrect email or password." through a 401 override.
