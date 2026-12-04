# Proposal

## Why

Class search gives names and times only. Credits, description, course attributes and prerequisites live in each subject's detail page, and without them students cannot judge or find subjects.

## What Changes

- Extend the assisted tool to read subject detail pages, in supervised batches.
- Store credits, description, attributes, area and prerequisite text per subject.
- Show prerequisites as information only.
- Let creators add or correct keywords and descriptions; imports never overwrite those edits.

## Capabilities

### New Capabilities
- `course-metadata`: descriptive data of subjects, its provenance and its display.

### Modified Capabilities

- `catalog-ingestion`: supervised extraction of subject details; imports keep manual edits. The capability is introduced by `add-siga-ingestion`, which must be archived first.

## Impact

- **Order:** after `add-siga-ingestion`.
- **Code:** `tools/siga` detail stage; models `subject_attributes`, `subject_keywords`; publisher; subject detail view.
