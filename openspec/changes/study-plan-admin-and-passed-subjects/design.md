# Design

## 1. Plan editor reuses the import endpoint
The editor builds a `CurriculumIn` body and sends it to the existing `PUT /curricula/{code}/{version}`, which already validates structure, replaces the plan and reports catalog matches. Editing loads `GET /curricula/{code}/{version}` and converts it back (prerequisite ids → names). No new endpoint, no second validation path. Changing the code or version of an existing plan saves a new plan; the old one stays until deleted (the UI says so). Passed marks survive because item keys are stable.

"Effective date" is the existing `effective_from` text (a term like `2025-1` or a date), not a new column.

## 2. Extra passed subjects live with the profile plan
`profile_curricula.extra_subjects` is a JSON list of `{catalog_code, name, slot_key|null}` (max 60). On `PUT`, each code is resolved against `subjects.catalog_code` and `subject_catalog_codes` and stored as the canonical code with the catalog name; unknown codes, codes already items of the plan and duplicates are dropped. `slot_key` must be the key of an elective or emphasis item of the chosen plan and unique, otherwise it is cleared. Assigned slot keys are added to `passed_keys`.

Trade-off: JSON instead of a table keeps it one row per profile like `passed_keys`; we never query across users.

## 3. Server-side exclusion
`build_context` already loads the user's saved plan for study-plan exclusions; it now also adds the plan's passed catalog codes and the extra subjects' codes to `passed` (always, also with a curated list). The frontend keeps sending device-marked passed codes.

## 4. Non-fitting recommendations
`only_fitting=false` keeps conflicting/pending candidates instead of counting them as excluded. They carry `verdict` (`conflicts`/`pending`), no `groups`, and a first reason "Clashes with your week" / "No scheduled time yet". Ranking puts `fits` first, then `pending`, then `conflicts`, then the existing keys. Combinations ignore the flag.

## 5. Passed marks in Explore are client-side
The browse list compares each row's catalog code with the union of plan-passed codes, extra subjects and device-passed codes. No search API change.
