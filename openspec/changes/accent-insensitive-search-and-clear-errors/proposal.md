## Why

1. Many course names have Spanish accents ("Cálculo", "Física"). The subject, teacher and room typeahead used SQL `ilike`, which ignores case but not accents, so typing "calculo" found nothing. Most students type without accents.
2. Error messages were inconsistent. Several screens ignored the backend's reason and showed "Error saving course" or "Error updating profile", and login showed "Invalid email or password" for every failure, including a server outage or no internet. Users couldn't tell what went wrong. Errors must still not give an attacker anything useful: whether an email exists (through login), stack traces or driver errors.

## What Changes

- **Accent-insensitive search**: `/courses/search/subjects` (still prefix), `/search/teacher-names` and `/search/locations` (still substring) compare case- and accent-folded text in Python (`app/text_search.py`, `unicodedata` NFD). Results keep their original spelling. The frontend's client-side filters (course list, multi-select) use the same folding (`src/lib/text.ts`).
- **Error message policy**, one helper (`src/lib/api-client.ts::apiErrorMessage` / `getErrorMessage`) used everywhere:
  - network failure → "Can't reach the server…"
  - 401 → session expired (login overrides it with "Incorrect email or password.")
  - 403 → backend reason or "You don't have permission…"
  - 429 → "Too many attempts…"
  - 4xx → the backend's `detail`, with 422 validation lists formatted as `field: message`
  - 5xx → a generic server message. A 5xx `detail` is never shown.
- **Login hardening**: an unknown email now pays the same bcrypt cost as a wrong password, so response time doesn't reveal registered emails. The 401 message stays identical for both cases.
- **No internal leaks**: `/health-db` no longer returns the driver exception text. The schedule generator returns its `400` message only for its own "no courses for subject" error; any other `ValueError` becomes the generic 500.
- **Kept on purpose**: signup still says "Email is already registered" and sharing still says "No user was found with that email address". The owner chose to keep both because they tell the user exactly what to fix.

## Capabilities

### New Capabilities
- `error-messages`: the user-facing error message policy.

### Modified Capabilities
- `courses`: typeahead search ignores accents.
- `auth`: login timing does not reveal whether an email exists.

## Impact

- Backend: `app/text_search.py` (new), `app/routers/courses.py`, `app/routers/auth.py`, `app/models/profile.py`, `app/routers/schedule.py`, `app/main.py`. No schema or migration changes.
- Frontend: `src/lib/api-client.ts`, `src/lib/text.ts` (new), and every page/component that shows API errors.
- Search loads the distinct subject/teacher/location values per query. That's fine at catalog size (hundreds of rows); see design.md.
