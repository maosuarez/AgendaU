## 1. Documentation and comments (zero behavior risk — do first)

- [x] 1.1 Translate `AGENTS.md` to English and verify no Spanish sentences remain (manual read-through)
- [x] 1.2 Translate `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/DEPLOYMENT.md`, `docs/TECHNOLOGIES.md` to English
- [x] 1.3 Translate `README.md` to English and verify all internal links still resolve
- [x] 1.4 Translate `openspec/config.yaml`'s `context` field to English
- [x] 1.5 Update `CONTRIBUTING.md`'s "Project language conventions" section to state the project is English-only (remove the now-incorrect Spanish-primary statement) and verify it matches reality after this change ships
- [x] 1.6 Translate all Spanish code comments in `backend/app/**` to English (grep for non-ASCII / common Spanish words as a starting point, e.g. `grep -rlP '[áéíóúñÁÉÍÓÚÑ]' backend/app`)
- [x] 1.7 Translate all Spanish code comments in `frontend/src/**` to English (same grep approach)

## 2. Backend: user-facing messages

- [x] 2.1 Translate all `HTTPException(detail=...)` strings in `backend/app/routers/auth.py` to English, matching the exact wording in `openspec/specs/auth/spec.md`'s MODIFIED requirements in this change, and verify `pytest backend/tests/test_auth.py -vv` passes with updated assertions
- [x] 2.2 Translate all `HTTPException(detail=...)` strings and Pydantic validator messages in `backend/app/routers/courses.py` / `backend/app/schemas/course*.py` to English, matching `openspec/specs/courses/spec.md`, and verify `pytest backend/tests/test_courses.py -vv` passes with updated assertions
- [x] 2.3 Translate the `HTTPException(detail=...)` string in `backend/app/routers/schedule.py` to English, matching `openspec/specs/schedule-generation/spec.md`, and verify `pytest backend/tests/test_schedule.py -vv` passes with updated assertions
- [x] 2.4 Translate the `HTTPException(detail=...)` strings in `backend/app/routers/comment.py` to English, matching `openspec/specs/comments/spec.md`, and verify `pytest backend/tests/test_comment*.py -vv` (or equivalent) passes
- [x] 2.5 Translate the `HTTPException(detail=...)` strings in `backend/app/routers/saved_schedules.py` and `backend/app/routers/shared_schedules.py` to English, matching their spec deltas, and verify the corresponding test files pass

## 3. Backend: day-of-week enum

- [x] 3.1 Update the `day` validator/enum in `backend/app/schemas/course_schedule.py` (or wherever it's defined) from `{"Lunes", ..., "Sabado"}` to `{"Monday", ..., "Saturday"}`
- [x] 3.2 Update any hardcoded Spanish day list/mapping used by `backend/app/routers/schedule.py` (the 12x6 matrix builder, `day_labels`, `freetime` key parsing) to English, and verify `pytest backend/tests/test_schedule.py -vv` passes
- [x] 3.3 Confirm whether `migrate-mysql-to-supabase` will land before, after, or together with this change (see this change's `design.md` sequencing note); if it lands first or together, fold the `course_schedules.day` value rewrite into that migration's transform step instead of doing a standalone `UPDATE`; if this change ships first, write and run a one-off `UPDATE course_schedules SET day = CASE day WHEN 'Lunes' THEN 'Monday' WHEN 'Martes' THEN 'Tuesday' WHEN 'Miercoles' THEN 'Wednesday' WHEN 'Jueves' THEN 'Thursday' WHEN 'Viernes' THEN 'Friday' WHEN 'Sabado' THEN 'Saturday' END` against the target database and verify `SELECT DISTINCT day FROM course_schedules` returns only English values
- [x] 3.4 Update `backend/app/routers/courses.py`'s bulk-import day validation/error messages to reference the English enum

## 4. Frontend: UI copy and day values

- [x] 4.1 Translate all visible strings in `frontend/src/app/**` (pages) to English
- [x] 4.2 Translate all visible strings in `frontend/src/components/**` to English, including any hardcoded Spanish day names used for calendar/matrix headers or the Excel export
- [x] 4.3 Update any frontend constant/lookup mapping day names (e.g. a `DAYS` array or `freetime` UI state keyed by day) from Spanish to English, keeping it in sync with the backend enum from task 3.1
- [x] 4.4 Version or migrate the `localStorage` schedule-generator draft key (per `design.md`'s risk note) so a pre-change draft with Spanish day keys doesn't silently break after deploy
- [x] 4.5 Update the Excel export column/day headers to English if they currently render Spanish day names

## 5. Verification

- [x] 5.1 Run `pytest -vv --cov=app` in `backend/` and confirm all tests pass with the new English strings/enum
- [x] 5.2 Run `npm run build` and `npm run lint` in `frontend/` and confirm both succeed
- [x] 5.3 Manually click through: signup/login, generate a schedule with freetime blocks, save a schedule, share a schedule, post/edit/delete a comment, create/edit/delete a course (single and bulk import), admin user management — confirm no Spanish text or Spanish day values appear anywhere in the UI or network responses
- [x] 5.4 Run `grep -rP '[áéíóúñÁÉÍÓÚÑ]' frontend/src backend/app docs AGENTS.md README.md openspec/specs` (excluding this change's own directory) and resolve or consciously accept every remaining match (e.g. a person's name in an example is fine; a UI string is not)
- [x] 5.5 Run `openspec validate --specs` and confirm the updated specs are valid before archiving this change
