# Tasks

## 1. Snapshot format

- [x] 1.1 Add the optional `subjects` section and area `name` to the snapshot schema and validator; verify old snapshots still validate and bound errors are reported
- [x] 1.2 Extend the sample snapshot fixture with details, with and without prerequisites; verify it validates

## 2. Storage and publication

- [x] 2.1 Alembic revision for area, credits, description with source, attributes, prerequisites and `subject_keywords`; verify upgrade, downgrade, models match and `docs/DATABASE.md`
- [x] 2.2 Publish details preserving manual values, keeping omitted values and reverting; verify the overwrite, omission, idempotence and revert tests
- [x] 2.3 Unambiguous prerequisite linking; verify code, match and ambiguity tests

## 3. API and interface

- [x] 3.1 Subject detail endpoint and creator curation with bounds; verify auth, 403 and 422 tests
- [x] 3.2 Subject detail view with prerequisites and sources; verify unknown data, mobile width, lint and build

## 4. Documentation

- [x] 4.1 Document the `subjects` section in the catalog import runbook; verify the sample publishes with `--dry-run`
