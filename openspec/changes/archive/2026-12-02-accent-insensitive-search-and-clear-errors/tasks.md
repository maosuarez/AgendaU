# Tasks

## 1. Accent-insensitive search

- [x] 1.1 Add `backend/app/text_search.py` (`fold`, `matches`).
- [x] 1.2 Use it in `/courses/search/subjects` (prefix), `/search/teacher-names` and `/search/locations` (substring); limit 20 after filtering.
- [x] 1.3 Add `frontend/src/lib/text.ts` and use it in the course list filter and `MultiSelect`.
- [x] 1.4 Tests: accent-free query finds accented subject/teacher; accented query finds unaccented subject; prefix-only preserved; `fold` unit test.

## 2. Safe, specific errors

- [x] 2.1 `apiErrorMessage` / `getErrorMessage` in `src/lib/api-client.ts` with the status policy.
- [x] 2.2 Use them in auth-context, login, signup, profile, change-password, courses (list/save/delete/bulk), course-form, comments, saved/shared schedules (load and delete, which were silent before), schedule display (save/share), schedule generator, subject search, admin users.
- [x] 2.3 Login: `burn_password_check` for unknown emails; test that it runs.
- [x] 2.4 `/health-db` stops returning exception text; schedule generator only echoes `NoCoursesForSubjectError`.

## 3. Verification

- [x] 3.1 `SECRET_KEY=test-secret uv run pytest` passes.
- [x] 3.2 `npx tsc --noEmit`, `npm run lint`, `npm run build` pass.
- [x] 3.3 Manual: search "calculo" / "fisica" in the generator and course form; log in with a wrong password, with the backend stopped, and with a duplicate signup email.
