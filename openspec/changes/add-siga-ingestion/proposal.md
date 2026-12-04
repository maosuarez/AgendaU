# Proposal

## Why

The catalog is typed or pasted by hand. A full term (2027-1 at one university: 3,049 groups, 10,202 blocks) cannot be maintained that way, and every university publishes its offering differently. AgendaU must let each installation load its own offering in bulk, reviewably and reversibly, without the project depending on any particular registrar.

## What Changes

- Define a versioned catalog snapshot file (JSON) that any installation can produce from its own source.
- Add validation of a snapshot before publication.
- Add an operator command that previews the differences and publishes the snapshot to the catalog only after explicit confirmation, in one transaction, and can revert it.
- Accept imported groups that lack a schedule or an instructor.
- Out of the project: reading any specific registrar (e.g. SIGA). An automated reader was prototyped and dropped (2026-12-04 decision): it only served one university. Such helpers stay outside the repository (`tools/` is gitignored).
- First publication for the existing installation: the 2027-1 offering already loaded in a `siga` schema is converted locally into a snapshot and published through the same path, reconciling the 47 existing groups.

## Capabilities

### New Capabilities
- `catalog-ingestion`: snapshot validation and controlled, revertible publication.

### Modified Capabilities
- `courses`: imported groups may lack schedule or instructor; manual creation rules are unchanged.

## Impact

- **Order:** after `add-term-aware-catalog` and `generalize-conflict-engine`.
- **New:** `backend/app/catalog_snapshot.py`, `backend/app/catalog_publish.py`, table `catalog_publications`, `backend/scripts/catalog_prod.sh`.
- **Security:** the repository is public; snapshots and any registrar data stay out of it.
