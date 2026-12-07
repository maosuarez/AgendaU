# Proposal

## Why

Study plans can only be loaded by an operator with a JSON file through the API or CLI, so a creator cannot add or fix a plan from the app. Students who passed subjects still see them in Explore as if they were pending, cannot say which subject filled an elective slot (or record a passed subject the plan does not list), and get those subjects recommended again. In Electives mode every recommendation must fit the week, with no way to also see eligible electives that clash with it.

## What Changes

- New creator page `/admin/study-plans`: list stored plans, create one or edit an existing one in a form (program code and name, version, effective date, declared total credits, semesters with their credit limit and items with name, credits, kind, category, catalog code and prerequisites/corequisites), import a JSON file into the form, see live semester and plan totals, save (existing `PUT /curricula/{code}/{version}`, showing its catalog-match report) and delete. A "Study plans" link appears in the navigation for creators.
- `profile_curricula` gains `extra_subjects`: catalog subjects the student passed that are not plan items, each optionally assigned to one elective or emphasis slot of the plan. `GET/PUT /me/curriculum` read and write it; codes are checked against the catalog and canonicalized; a slot holds at most one subject and an assigned slot counts as passed.
- The Profile study plan lets the student pick, for an elective/emphasis slot, the subject they took, and add other passed subjects not in the plan.
- `POST /electives/recommend|combinations` also exclude, for the signed-in user, the catalog codes passed in their saved plan and their extra subjects.
- Explore (all subjects): subjects passed in the study plan, extra subjects, or marked passed on the device are still listed, struck through with a "Passed" badge.
- Electives mode: new "Only what fits my week" switch. `ElectiveRequest.only_fitting` (default `true`, the current behaviour); with `false`, eligible electives that clash or have no time yet are also listed after the fitting ones, each with a `verdict`. Credit bundles stay fit-only.

## Capabilities

### Modified Capabilities
- `curricula`: creators edit plans from the app.
- `profile-curriculum`: extra passed subjects and elective-slot assignments.
- `elective-discovery`: profile-passed exclusion on the server, passed marks in Explore, optional non-fitting recommendations.

## Impact

- **Backend:** `app/models/profile_curriculum.py`, `app/schemas/profile_curriculum.py`, `app/routers/me_curriculum.py`, `app/electives.py`, `app/schemas/electives.py`, `app/routers/electives.py`, new Alembic revision, tests.
- **Frontend:** new `src/app/admin/study-plans/page.tsx`, `src/lib/curricula.ts`, `src/components/profile/study-plan.tsx`, `src/app/explore/page.tsx`, `src/lib/electives.ts`, `src/components/navbar.tsx`.
- **Data:** additive JSON column `profile_curricula.extra_subjects` (default empty list).
- **Compatibility:** all new request fields are optional with the current behaviour as default.
