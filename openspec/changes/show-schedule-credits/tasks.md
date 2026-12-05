# Tasks

- [x] 1. Backend: add `credits` to `CourseInfo` and `total_credits` to `ScheduleResponse` (`backend/app/schemas/schedule.py`, `backend/app/routers/schedule.py`), counting each subject once even across multiple components
- [x] 2. Backend: add optional `credits` to `SubjectOption` (`backend/app/schemas/course.py`, `backend/app/routers/courses.py`)
- [x] 3. Backend tests: verify `credits` and `total_credits` on `/generate-schedules` (known, multi-component, partial, unknown) and `/courses/search/subjects`
- [x] 4. Frontend: add credit summary helpers (`frontend/src/lib/schedule.ts`, `frontend/src/lib/my-week.ts`) and display total/per-course credits in `ScheduleDisplay`, `ScheduleCard`, `ScheduleGenerator`, `SubjectSearch`, and `Explore`
- [x] 5. Run full backend test suite, frontend lint, and frontend production build
