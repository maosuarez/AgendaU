# Tasks

## 1. Safety net

- [ ] 1.1 Capture golden outputs of the current generator for a fixed seed and weekly in-range fixtures; verify the suite passes before any change
- [ ] 1.2 Add anonymized fixtures reproducing: half hours, evening, Sunday, split date ranges, LEC+LAB, several instructors, unscheduled block

## 2. Conflict core

- [ ] 2.1 Create `app/scheduling/` with meeting types and the overlap function, free of FastAPI and SQLAlchemy; verify unit tests for every scenario in the delta spec
- [ ] 2.2 Build options per subject across components and links; verify LEC+LAB and no-compatible-pair tests
- [ ] 2.3 Replace the matrix generator, keeping caps and shuffle; verify golden cases give the same valid set
- [ ] 2.4 Benchmark 8 subjects with the most groups; verify one request finishes under 2 s on a development machine, then remove `numpy` if unused

## 3. Persistence and API

- [ ] 3.1 Alembic revision for block dates and nullable day and times; verify upgrade and downgrade on SQLite and Postgres
- [ ] 3.2 Apply the new day, time and overlap rules to create, update and bulk import; verify tests and update `docs/DATABASE.md`
- [ ] 3.3 Add `catalog_code`, `blocks`, `notices` and dynamic labels; verify contract tests keep all previous fields
- [ ] 3.4 Update input bounds; verify the 422 tests

## 4. Frontend

- [ ] 4.1 Derive hours and days from the response in `lib/schedule.ts` and week views; verify an evening and a Sunday result on desktop and mobile widths
- [ ] 4.2 Show notices, pending blocks and date ranges; verify with the fixtures
- [ ] 4.3 Keep rendering old saved and shared schedules; verify with a JSON snapshot taken before this change
- [ ] 4.4 Extend the free-time grid and course form to the new days and times; verify lint and build

## 5. Release

- [ ] 5.1 Run backend tests, lint and build; compare with the baseline of 1.1
- [ ] 5.2 Update `openspec/config.yaml` context and `docs/ARCHITECTURE.md` to drop the 12x6 model; verify no remaining mention

## Workflow follow-up

- Deploy and archive before publishing SIGA data.
