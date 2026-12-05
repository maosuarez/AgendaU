# Proposal

## Why

The catalog holds names and times only. Credits, description, course attributes and prerequisites are what students use to judge or find a subject, and the platform has nowhere to keep them.

## What Changes

- Extend the generic catalog snapshot with an optional `subjects` section: credits, description, attributes and prerequisite text (optionally with the catalog codes it names), and an optional label per area. Each installation fills it from its own sources; the project ships no reader for any university.
- Store credits, description, attributes, area and prerequisite text per subject, with the source of each curated value.
- Show a subject detail view; prerequisites are information only.
- Let creators add or correct keywords and descriptions; publications never overwrite those edits.

## Capabilities

### New Capabilities
- `course-metadata`: descriptive data of subjects, its provenance and its display.

### Modified Capabilities

- `catalog-ingestion`: snapshots may carry subject details; publication keeps manual edits and stays revertible. The capability is introduced by `add-siga-ingestion`, which must be archived first.

## Impact

- **Order:** after `add-siga-ingestion`.
- **Code:** `app/catalog_snapshot.py` (optional `subjects`, area `name`), `app/catalog_publish.py`; subject columns and table `subject_keywords`; `GET /subjects/{id}`, `PUT /subjects/{id}/curation`; subject detail page.
