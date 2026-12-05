# Design

## Storage

`profile_curricula`: `profile_id` (PK, FK `profiles.id` ON DELETE CASCADE), `program_code`, `version`, `passed_keys` (JSON list of strings), `updated_at`. One row per profile; `Profile.curriculum` relationship with `cascade="all, delete-orphan"` so account deletion removes it on every engine.

The plan is linked by `(program_code, version)` strings, not by `curricula.id`: re-importing a plan deletes and recreates its rows, and the student's choice must survive that. If the plan is later deleted, `GET /me/curriculum` still returns the choice with `available: false` and the interface asks to pick another.

## Item keys

`key` = the item's catalog code when it has one; otherwise `s{semester}:{name_key(name)}#{n}` where `n` counts items of that folded name in the semester (1-based), so two "Electiva" slots in semester 5 get `…#1` and `…#2`. Computed when the plan is read; not stored.

Consequences: a re-import keeps passed marks for unchanged items; switching to another version of the program keeps marks of subjects with the same catalog code (and of slots at the same semester/name). Keys that do not exist in the chosen plan are dropped on save.

## API (`get_current_user`)

- `GET /me/curriculum` → `{program_code, version, available, passed_keys, updated_at}` or `null`.
- `PUT /me/curriculum` body `{program_code, version, passed_keys}` → 404 if the plan is not stored; keys not in the plan are dropped; at most 400 keys (422 above). Returns the stored state.
- `DELETE /me/curriculum` → 204.

Contents are never logged. Rate limits: none beyond the existing ones (single small row per user).

## Frontend

- `src/lib/curricula.ts`: types, `fetchCurricula`, `fetchCurriculum`, `fetchMyCurriculum`, `saveMyCurriculum`, `clearMyCurriculum`.
- Profile page: a fourth tab **Study plan** (also in no-auth mode). Picker (program name · version), then semesters as panels: each item a checkbox row with name, credits, kind badge (elective/emphasis), category, catalog code, prerequisites ("requires …", highlighted when not passed) and requirement text. Header shows passed/total credits and a progress bar; each semester shows passed/total and its credit limit. Changes save with an explicit **Save** button (dirty state shown) to avoid a request per click.
- Elective explorer: when signed in and the profile has a plan, passed catalog codes from it are merged into `passed_codes`, and a line says "N passed subjects from your study plan are excluded".

## Not in this change

Recommending what to take next from the plan, checking prerequisites in the generator, and prefilling the elective list's program from the plan.
