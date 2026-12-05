# Proposal

## Why

Study plans are stored (`add-curricula`) but a student cannot pick theirs, see it or track what they passed: there is no interface and no link to the account. Students want their plan tied to their profile, so it follows them across devices and is visible from the Profile page.

## What Changes

- A profile MAY hold one study plan (program code + plan version) and the set of plan items the student marked as passed. Stored on the server, tied to the account, removed with it.
- Endpoints for the signed-in user: read, set/replace and clear their plan and passed items (`/me/curriculum`). Viewers and creators alike; works in no-auth mode for the local profile.
- Plan items get a stable `key` (the catalog code for matched subjects, otherwise semester + name + occurrence), so passed marks survive a re-import of the plan and carry over to another version of the same program where subjects coincide.
- Profile page gets a **Study plan** tab: choose a plan from the stored ones, see it by semester (items, credits, credit limit, prerequisites, requirement text), mark items passed, and see progress (credits passed / total, per semester and overall). Saved to the account.
- The elective explorer treats the catalog codes passed in the profile's plan as passed, in addition to the ones kept on the device.

## Capabilities

### New Capabilities
- `profile-curriculum`: a signed-in user's chosen study plan and passed items, stored on their profile.

### Modified Capabilities
- `curricula`: plan items expose a stable key.
- `elective-discovery`: "Student context is not stored on the server" is narrowed: the study plan and passed items the user saves to their profile are stored; the rest of the elective context (program list, missing credits, interests) stays on the device. Recommendations also exclude subjects passed in the profile's plan.

## Impact

- **Order:** after `add-curricula` (archived) and `fix-generator-same-name-subjects`.
- **Code:** model `profile_curricula` + Alembic revision; schema `app/schemas/profile_curriculum.py`; router `app/routers/me_curriculum.py`; `curriculum_out` adds `key`; frontend `src/app/profile/page.tsx` (new tab), `src/components/profile/study-plan.tsx`, `src/lib/curricula.ts`, `src/app/electives/page.tsx`.
- **Data:** new table, one row per profile at most. No grades are ever requested or stored.
- **Docs:** `docs/DATABASE.md`, `docs/ARCHITECTURE.md`.
