# Proposal

## Why

When a student opens a saved (or shared) schedule and wants to regenerate options with those same subjects or tweak the combination by adding/removing courses, they currently have to go back to the generator and manually search and add each subject one by one.

## What Changes

- Viewing a saved or shared schedule (`ScheduleDisplay` with `canLoadInGenerator`) displays a "Use in generator" toolbar action.
- Clicking it deduplicates the schedule's subjects (so multi-component subjects like `LEC` + `LAB` become one generator card) and loads them into the active term's generator week (`useMyWeek`), then navigates to `/dashboard`.
- If the generator is empty, those subjects are loaded immediately; if the generator already has courses, a dialog lets the user choose between replacing the existing courses with only the schedule's subjects or adding the missing ones (up to the 12-course limit), preserving blocked free-time hours.

## Capabilities

### Modified Capabilities
- `saved-schedules`: viewing a saved (or shared) schedule provides an action to load its unique subjects into the schedule generator.

## Impact

- **Frontend:** `frontend/src/lib/my-week.ts`, `frontend/src/components/schedule-display.tsx`, `frontend/src/app/saved-schedules/page.tsx`, `frontend/src/app/shared-schedules/page.tsx`.
- **Backend / Data / migrations:** none.
- **Compatibility:** works with both newly saved schedules (with `catalog_code` and `credits`) and legacy saved schedules (`ScheduleGenerator` hydrates missing codes/professors/credits automatically on `/dashboard`).
