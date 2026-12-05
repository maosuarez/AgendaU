# Tasks

## 1. Snapshot format and publisher

- [x] 1.1 Snapshot format and validation rules with a report; verify one test per rejection
- [x] 1.2 Diff and dry run; verify no writes without confirmation
- [x] 1.3 Transactional apply with id preservation, inactivation and name reconciliation; verify idempotence and failure-in-the-middle tests
- [x] 1.4 Run records and revert; verify catalog equality after revert
- [x] 1.5 Allow imported groups without instructor or time in listings, generator and catalog page (`courses.teacher_id` is already nullable; the revision adds `catalog_publications`); verify API tests and the page with imported data

## 2. First publication and documentation

- [x] 2.1 Convert the `siga` schema into a snapshot (local helper, outside the repository); verify 3,049 groups and 10,202 blocks
- [x] 2.2 Rehearse on a restored production copy; verify the 47 existing groups keep their ids and weekly pattern
- [x] 2.3 Write the operator runbook in `docs/DEPLOYMENT.md` (build, validate, publish, revert); verify by following it on the rehearsal copy

Rehearsal (2026-12-04) on a local Postgres restored from a production dump (`public` + `siga`): revision `d4b7e1f90a52` applied; conversion gave 86 areas, 3,049 groups, 10,202 blocks; publish 2.7 s; the 47 existing groups kept ids and weekly pattern (47/47); republish changed nothing; revert restored the exact previous catalog; the catalog page and the generator showed imported groups without instructor or time. 31 manual subject names (e.g. "CORE 2") take the registrar's text, as decision 5 says.

## Release (pending, needs approval: writes to production)

- Back up, apply `d4b7e1f90a52` with `migrate_prod.sh`, deploy, then publish the converted 2027-1 snapshot with `catalog_prod.sh`.

## Dropped

- Supervised registrar reader (`tools/siga`, Playwright): prototyped, then dropped on 2026-12-04 because it only served one university. Kept locally, gitignored.

## Workflow follow-up

- After verifying production, drop the `siga` schema by hand.
