# Tasks

## 1. Snapshot format

- [ ] 1.1 Add the optional `subjects` section and area `name` to the snapshot schema and validator; verify old snapshots still validate and bound errors are reported
- [ ] 1.2 Extend the sample snapshot fixture with details, with and without prerequisites; verify it validates

## 2. Storage and publication

- [ ] 2.1 Alembic revision for area, credits, description with source, attributes, prerequisites and `subject_keywords`; verify upgrade, downgrade, models match and `docs/DATABASE.md`
- [ ] 2.2 Publish details preserving manual values, keeping omitted values and reverting; verify the overwrite, omission, idempotence and revert tests
- [ ] 2.3 Unambiguous prerequisite linking; verify code, match and ambiguity tests

## 3. API and interface

- [ ] 3.1 Subject detail endpoint and creator curation with bounds; verify auth, 403 and 422 tests
- [ ] 3.2 Subject detail view with prerequisites and sources; verify unknown data, mobile width, lint and build

## 4. Documentation

- [ ] 4.1 Document the `subjects` section in the catalog import runbook; verify the sample publishes with `--dry-run`
