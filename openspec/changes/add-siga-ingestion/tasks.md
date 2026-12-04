# Tasks

## 1. Contract and parsing

- [ ] 1.1 Scaffold `tools/siga` with its own `pyproject.toml` and gitignore for snapshots and browser data; verify `git status` stays clean after a run
- [ ] 1.2 Define the versioned snapshot schema with Pydantic; verify round-trip tests
- [ ] 1.3 Implement parsers (days, times, dates, instructors, "Por Determinar", zero-length times); verify unit tests with the formats listed in design.md
- [ ] 1.4 Save sanitized result-page fixtures; verify a test fails if a student name or session token appears

## 2. Assisted browser

- [ ] 2.1 Command `siga extract --term 2027-1 --career PREG`: interactive check, headed browser, wait for sign-in; verify it exits when stdin is not a terminal
- [ ] 2.2 Page objects for class search including the over-50 confirmation and clearing old errors; verify against fixtures
- [ ] 2.3 Per-area verification, checkpoint, resume and pause on expired session; verify by interrupting a real supervised run
- [ ] 2.4 Rich progress and final summary (areas, groups, blocks, failures); verify totals against the snapshot
- [ ] 2.5 Inspect class detail for subjects with several components and record whether SIGA links them; verify with the finding written in design.md

## 3. Publisher

- [ ] 3.1 Validation rules and report; verify one test per rejection
- [ ] 3.2 Diff and dry run; verify no writes without confirmation
- [ ] 3.3 Transactional apply with id preservation, inactivation and name reconciliation; verify idempotence and failure-in-the-middle tests
- [ ] 3.4 Run records and revert; verify catalog equality after revert
- [ ] 3.5 Make the primary instructor optional (Alembic revision) and allow imported groups without instructor or time in listings and generator; verify API and UI tests

## 4. First publication and documentation

- [ ] 4.1 Converter from the `siga` schema to a snapshot; verify 3,049 groups and 10,202 blocks
- [ ] 4.2 Rehearse on a restored production copy; verify the 47 existing groups keep their ids and weekly pattern
- [ ] 4.3 Write the operator runbook in `docs/DEPLOYMENT.md` (sign in, extract, review, publish, revert); verify by following it end to end

## Workflow follow-up

- Confirm permission with the university before sharing the tool.
- After verifying production, drop the `siga` schema by hand.
