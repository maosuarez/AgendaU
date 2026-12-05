# Design

## Context

The catalog is loaded from a university-agnostic snapshot JSON (`app/catalog_snapshot.py`) and published with review, one transaction and revert (`app/catalog_publish.py`). Subjects are keyed by catalog code (area + catalog number). How an installation obtains descriptive data (an export, a spreadsheet, a script of its own) is outside the project.

## Goals / Non-Goals

**Goals:** carry descriptive data through the same reviewed, revertible publication; clear provenance; curated values survive re-publication.

**Non-Goals:** reading any registrar; enforcing prerequisites; reading student records; generating text with a model inside the application.

## Decisions

### 1. Optional snapshot section, same schema version
`subjects: [{area, catalog_number, credits?, description?, attributes?, prerequisites?, prerequisite_codes?}]` and `areas[].name?`. Every field is optional and old snapshots stay valid, so `schema_version` remains 1. A field left out keeps the stored value; a field given replaces the catalog value. Entries whose code has no group in the snapshot are reported as warnings and ignored.

### 2. Storage on `subjects` plus a keyword table
Columns: `area_code`, `area_name`, `credits` (integer 0–60), `description`, `description_source`, `attributes` (JSON list as received), `prerequisites` (text), `prerequisite_codes` (JSON list). Table `subject_keywords(subject_id, keyword, source)`.
- *Alternative:* normalized attribute and area tables. More joins for a list read in Python anyway; revisit if attributes need their own metadata.

### 3. Provenance
Sources are `catalog` (from a snapshot), `manual` (a creator) and `suggested` (an offline suggestion file, see `add-topic-search`). Publication writes a description only when its source is not `manual`. Keywords come only from creators and suggestions.

### 4. Prerequisites
Store the original text. Links are computed when the subject is read: codes listed in `prerequisite_codes` link directly; otherwise the text is split on common separators (`,`, `;`, ` y `, ` and `, ` o `, ` or `, after an optional `LABEL:` prefix) and a part links only when it equals exactly one subject name ignoring case and accents. Anything else is shown as text only.

### 5. Revert
The publication record stores the previous detail values of every subject it changed, so `revert` restores them with the rest.

## Risks / Trade-offs

- [Installations without descriptive data] → everything shows as unknown and nothing fails.
- [Poor descriptions] → manual descriptions and keywords, visible source.

## Migration Plan

One additive Alembic revision (nullable columns, new table). Rollback by downgrade; data in the new columns is lost.

## Open Questions

None.
