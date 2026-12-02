## 1. Baseline

- [x] 1.1 Run `npm run lint` in `frontend/` and save the full output as the baseline (should match: 43 problems, 32 errors, 11 warnings, across the 12 files listed below — if the count differs, the codebase has moved since this change was planned; re-derive the task list from the fresh output before proceeding)

## 2. `no-explicit-any` and unused-variable fixes (lowest risk — do first)

- [x] 2.1 `frontend/src/app/admin/users/page.tsx` (lines 44, 75, 96): replace `any` with a concrete `Profile`/user type matching `openspec/specs/auth/spec.md`'s `GET /auth/users` response shape
- [x] 2.2 `frontend/src/app/profile/page.tsx` (lines 194, 218): replace `any` with concrete types; also remove or use the unused `logout` (line 16) and unused `err` catches (lines 150, 180) per `@typescript-eslint/no-unused-vars`
- [x] 2.3 `frontend/src/app/saved-schedules/page.tsx` (line 14): replace `any` with the saved-schedule type matching `openspec/specs/saved-schedules/spec.md`
- [x] 2.4 `frontend/src/app/settings/page.tsx` (line 91): replace `any` with a concrete type
- [x] 2.5 `frontend/src/app/shared-schedules/page.tsx` (line 15): replace `any` with the shared-schedule type matching `openspec/specs/shared-schedules/spec.md`
- [x] 2.6 `frontend/src/components/schedule-generator.tsx` (lines 39, 42, 168, 195, 244): replace `any` with concrete types matching `openspec/specs/schedule-generation/spec.md`'s `ScheduleResponse`/`CourseInfo` shapes
- [x] 2.7 `frontend/src/app/layout.tsx` (lines 7-8): remove or use the unused `_geist`/`_geistMono` variables
- [x] 2.8 Run `npm run lint` and verify all `@typescript-eslint/no-explicit-any` and `@typescript-eslint/no-unused-vars` findings from the baseline are gone

## 3. "Variable accessed before it is declared" fixes

- [x] 3.1 `frontend/src/app/auth-context.tsx` (lines 35, 37): move the `checkAuth` declaration above its first use, then verify auth still works (login, logout, page refresh keeping session) manually
- [x] 3.2 `frontend/src/app/courses/page.tsx` (line 105): move the `fetchCourses` declaration above its first use, then verify the courses list still loads/refreshes correctly after create/edit/delete/bulk-import
- [x] 3.3 `frontend/src/app/settings-context.tsx` (lines 21, 26-29): reorder `loadSettings`/`applyTheme`/`applyDensity`/`applyFontSize`/`applyAccessibility` so each is declared before use, then verify theme/density/font/accessibility settings still apply correctly on load and on change
- [x] 3.4 `frontend/src/components/comment-section.tsx` (lines 45, 49): move the `fetchComments` declaration above its first use, then verify comments still load and refresh after post/edit/delete
- [x] 3.5 Run `npm run lint` and verify all "Cannot access variable before it is declared" findings from the baseline are gone

## 4. `set-state-in-effect` fixes (highest behavior risk — do last, verify each one manually)

- [x] 4.1 `frontend/src/components/schedule-generator.tsx` (line 51: restoring a saved course-selection draft from `localStorage`; line 82: restoring a saved-schedules banner from `localStorage`): convert both to lazy `useState(() => ...)` initializers per `design.md`'s decision (a), removing the mount effect; manually verify a previously-saved draft still restores correctly on page load
- [x] 4.2 `frontend/src/components/subject-search.tsx` (line 27: clearing suggestions/error/loading when `searchTerm` is empty): apply `design.md`'s decision (b) or (c) as appropriate; manually verify typing and clearing the subject search box still behaves correctly
- [x] 4.3 `frontend/src/app/admin/users/page.tsx` (line 53): fix per `design.md`'s decision tree; manually verify the admin users page still loads and updates correctly
- [x] 4.4 `frontend/src/app/profile/page.tsx` (lines 54, 89): fix per `design.md`'s decision tree; manually verify the profile page still loads user data and comments correctly
- [x] 4.5 `frontend/src/app/saved-schedules/page.tsx` (line 48): fix per `design.md`'s decision tree; manually verify the saved-schedules list still loads correctly
- [x] 4.6 `frontend/src/app/shared-schedules/page.tsx` (line 50): fix per `design.md`'s decision tree; manually verify the shared-schedules (received) list still loads correctly
- [x] 4.7 `frontend/src/components/autocomplete-input.tsx` (line 46): fix per `design.md`'s decision tree; manually verify autocomplete suggestions still populate correctly
- [x] 4.8 Run `npm run lint` and verify all `react-hooks/set-state-in-effect` findings from the baseline are gone

## 5. Remaining warnings

- [x] 5.1 `frontend/src/app/profile/page.tsx` (line 90): resolve the `fetchMyComments` missing-dependency warning (add to deps, wrap in `useCallback`, or suppress with a documented reason if intentional)
- [x] 5.2 `frontend/src/app/settings-context.tsx` (lines 31, 40): resolve the missing-dependency warnings for `applyAccessibility`/`applyDensity`/`applyFontSize`/`applyTheme`
- [x] 5.3 `frontend/src/components/autocomplete-input.tsx` (line 74): resolve the `fetchSuggestions` missing-dependency warning (the lint message itself suggests wrapping the parent's definition in `useCallback` if it changes too often)
- [x] 5.4 `frontend/src/components/comment-section.tsx` (line 46): resolve the `fetchComments` missing-dependency warning
- [x] 5.5 `frontend/src/components/schedule-generator.tsx` (line 89): resolve the `showingScheduleDisplay` missing-dependency warning

## 6. Final verification

- [x] 6.1 Run `npm run lint` and confirm 0 errors, 0 warnings (or every remaining warning has an inline suppression with a documented reason)
- [x] 6.2 Run `npm run build` and confirm it still succeeds
- [x] 6.3 Manually click through every touched page/flow one more time end-to-end: login/logout, courses CRUD + bulk import, admin users, profile (view/edit/comments), settings (theme/density/font/accessibility), schedule generation + subject search + autocomplete, saved schedules, shared schedules, comments
- [x] 6.4 Confirm the "Frontend Lint" job in `.github/workflows/tests.yml` passes on the PR — Verified 2026-12-02: the "Tests" workflow on main (merge 3117163, run 46952735852) succeeded; the previous runs on main had been failing.
