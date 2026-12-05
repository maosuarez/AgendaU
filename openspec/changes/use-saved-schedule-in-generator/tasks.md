# Tasks

- [x] 1. Add helper in `frontend/src/lib/my-week.ts` (or `useMyWeek`) to build deduplicated `GeneratorCourse` items and replace or merge them into the active term's week
- [x] 2. Add `canLoadInGenerator` toolbar action and replace/add confirmation dialog to `frontend/src/components/schedule-display.tsx`
- [x] 3. Enable `canLoadInGenerator` in `frontend/src/app/saved-schedules/page.tsx` and `frontend/src/app/shared-schedules/page.tsx`
- [x] 4. Run `npm run lint`, `npx tsc --noEmit`, `npm run build`, and `openspec validate use-saved-schedule-in-generator`
