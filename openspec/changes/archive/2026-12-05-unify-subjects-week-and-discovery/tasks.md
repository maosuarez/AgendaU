# Tasks

## 1. Backend: Subject Deduplication & Migration
- [x] 1.1 Add `subject_name_key` and `normalize_subject_name` helpers in `app/text_search.py` (or `app/catalog.py`) handling Spanish sentence casing, Roman numerals, and technical acronyms.
- [x] 1.2 Add `Subject.normalized_name` and `SubjectCatalogCode` model in `app/models/subject.py`, and export it in `app/models/__init__.py`.
- [x] 1.3 Create Alembic migration adding `subject_catalog_codes` and `subjects.normalized_name`, merging existing duplicate subjects (repointing `courses.subject_id`, `courses.subject`, `subject_keywords`, merging metadata, populating `subject_catalog_codes`), and normalizing names.
- [x] 1.4 Update `app/catalog.py`, `app/catalog_publish.py`, `app/subject_details.py`, `app/subject_search.py`, and `app/curricula.py` to resolve via `normalized_name` and `SubjectCatalogCode` aliases.
- [x] 1.5 Update `app/routers/courses.py` (`/search/subjects`, `/search/codes`, `/search/teachers`) and `app/routers/schedule.py` (`ScheduleGenerator`) to return 1 canonical subject per normalized name and combine all active groups across catalog code aliases.

## 2. Backend: Single-State Fit Engine & Plan-Aware Electives
- [x] 2.1 Extend `app/scheduling/fit.py` (`MultiOptionFitContext` / `FitContext`) to evaluate compatibility against partial combinations of flexible Generator courses (`courses`) plus `selected_codes` and `freetime`.
- [x] 2.2 Update `app/schemas/fit.py` and `app/routers/fit.py` to accept `courses` (bounded <= 12) alongside `selected_codes` and `freetime`, returning `fits`/`conflicts`/`pending` against valid combinations.
- [x] 2.3 Update `app/schemas/electives.py`, `app/electives.py`, and `app/routers/electives.py` to accept `courses`, exclude subjects in the authenticated user's saved `ProfileCurriculum`, require zero published prerequisites (`prerequisites` and `prerequisite_codes` empty) in open/plan mode, and label missing-plan open exploration.

## 3. Frontend: Single-State Week & Clean Schedule Display
- [x] 3.1 Replace the split draft/pinned store in `frontend/src/lib/my-week.ts` with a single per-term Generator/week store (`courses` + `freetime`, migrating existing `scheduleDraft_v2` / `agendau.myWeek.v1` data cleanly).
- [x] 3.2 Update `frontend/src/components/schedule-generator.tsx`, `frontend/src/components/subject-search.tsx`, and `frontend/src/app/courses/page.tsx` to use the single store, remove pinned-only cards, and add/toggle sections as normal Generator cards.
- [x] 3.3 Update `frontend/src/components/schedule-display.tsx` so week-grid blocks show only the subject name (or abbreviation on narrow columns) while keeping all metadata in the right-hand Courses panel and mobile dialog.

## 4. Frontend: Unified Explore & Electives + Full-Scroll Profile
- [x] 4.1 Redesign `frontend/src/app/explore/page.tsx` to converge Explore and Electives into one view: single left Filter panel, Area browser `Dialog` modal, Electives mode controls, and a nested-scroll-free right workspace with `Recommendations` / `Credit combinations` tabs.
- [x] 4.2 Redirect `frontend/src/app/electives/page.tsx` to `/explore?mode=electives` and update `frontend/src/components/navbar.tsx` to show one unified `Explore` destination.
- [x] 4.3 Redesign `frontend/src/app/profile/page.tsx` into a full-width, full-scroll layout showing Account Details, Study Plan, Password, My Comments, and Danger Zone without hidden tabs.

## 5. Verification
- [x] 5.1 Add/update backend unit, integration, and migration tests (`test_migrations.py`, `test_courses.py`, `test_subjects.py`, `test_catalog_publish.py`, `test_scheduling_api.py`, `test_fit_api.py`, `test_electives.py`) and run `uv run pytest -vv`.
- [x] 5.2 Run `npm run lint` and `npx tsc --noEmit` in `frontend/` and verify zero errors (plus `npm run build`).
- [x] 5.3 Validate OpenSpec change with `openspec validate unify-subjects-week-and-discovery --strict`.
