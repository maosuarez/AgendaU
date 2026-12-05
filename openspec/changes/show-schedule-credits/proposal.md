# Proposal

## Why

Students generating or reviewing schedules cannot see the total number of semester credits for the courses they picked. Because credits are a core academic constraint when balancing a semester load (alongside the number of courses), students currently have to look up each subject's credits manually and add them up.

## What Changes

- `POST /generate-schedules` includes `credits` (`int | null`) on each `CourseInfo` item and `total_credits` (`int | null`) on each `ScheduleResponse`, counting each subject's credits once even when the subject has multiple components (e.g. LEC + LAB).
- `GET /courses/search/subjects` includes `credits` (`int | null`) on each `SubjectOption`.
- The generated schedule view (`ScheduleDisplay`) shows total credits next to the course count in the `Courses` panel header, as a summary pill in the toolbar, on individual course cards (when known), and in Excel exports.
- Saved and shared schedule cards (`ScheduleCard`) show total credits alongside the course count and day count when known.
- The schedule generator (`ScheduleGenerator`) displays total known credits next to the chosen course count while picking subjects.

## Capabilities

### Modified Capabilities
- `schedule-generation`: expose subject credits and total semester credits per generated schedule option (counting multi-component subjects once, and returning `null` when no subject has known credits), and display total credits in the schedule views.
- `courses`: include optional subject `credits` in `GET /courses/search/subjects` responses.

## Impact

- **Backend:** `backend/app/schemas/schedule.py`, `backend/app/routers/schedule.py`, `backend/app/schemas/course.py`, `backend/app/routers/courses.py`, tests in `backend/tests/`.
- **Frontend:** `frontend/src/lib/schedule.ts`, `frontend/src/lib/my-week.ts`, `frontend/src/components/subject-search.tsx`, `frontend/src/components/schedule-generator.tsx`, `frontend/src/components/schedule-display.tsx`, `frontend/src/components/app/schedule-card.tsx`, `frontend/src/app/explore/page.tsx`.
- **Data / migrations:** none (`Subject.credits` already exists).
- **Compatibility:** purely additive optional fields; schedules saved before this change lack `credits` and `total_credits` and continue to render without invented credit values.
