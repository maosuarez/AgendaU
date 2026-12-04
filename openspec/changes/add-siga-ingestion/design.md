# Design

## Context

Each university exposes its offering differently. One installation read the 2027-1 offering of its registrar (Oracle PeopleSoft "SIGA") once, interactively, into a `siga` schema. A supervised Playwright reader for that registrar was prototyped and then dropped from the project on 2026-12-04: it served a single university, while AgendaU must work anywhere with each installation loading its own data.

Formats seen in that offering, which the snapshot format must accommodate: blocks "to be determined" (no day/time), several instructors per block, placeholders such as "Personal" or "Por Determinar", a zero-length time (`00:00-00:00`), groups with more than 200 blocks, several components (LEC, LAB, PRA, TAL, SEM) per subject.

## Goals / Non-Goals

**Goals:** a documented file format any installation can produce; one command per stage; every publication reviewable and reversible.

**Non-Goals:** reading any specific registrar inside the project; enrollment or student records; scheduled imports.

## Decisions

### 1. A file is the boundary
Installations produce a versioned JSON snapshot (`schema_version`, `term`, `areas`, `groups`, `blocks`); `python -m app.catalog_publish` validates and publishes it with the backend's own models. How the file is produced is each installation's business.
- *Alternative:* a registrar reader in the project. Tied to one university and to its markup. Dropped.

### 2. Areas make completeness explicit
A snapshot lists the subject areas it covers with a status (`done`, `empty`, `failed`, `pending`) and optionally the count its source reported. Any `failed`/`pending` area, or a count that disagrees with the groups listed, refuses publication, so a partial read cannot inactivate the rest of the term.

### 3. Placeholders and unusable times
Common placeholders ("Personal", "Staff", "Por Determinar", "TBA") mean "none". A block whose end is not after its start, or with a day but no time, is stored without time and reported as a warning.

### 4. Publication
Validate, then diff by `(term, code)`: new, changed, unchanged, missing. Apply in one transaction. Missing groups become inactive, never deleted. Existing ids are kept. A drop of more than 20 % in group count needs an extra typed confirmation. Each publication stores a run record and the previous state of changed groups so it can be reverted.

### 5. Names
Registrar exports are often upper case and without accents. Existing manual accented spellings of subjects and teachers are kept when the folded text matches; otherwise the snapshot's text is stored as received.

### 6. First publication
A local converter (outside the repository) turns `siga.sections` and `siga.meetings` into a snapshot, so it follows the same path. The 47 existing groups match by class number and weekly pattern and keep their ids. The `siga` schema is dropped later, by hand, after verification.

## Risks / Trade-offs

- [Each installation must build its own snapshot] → documented format, a complete sample file, `validate` with a full report before anything is written.
- [A bad snapshot inactivates real groups] → completeness by area, typed confirmation, extra confirmation above a 20 % drop, revert, backup before publishing.
- [Component links (LEC↔LAB) are unknown] → not in the format yet; the generator keeps its "confirm the pairing" notice.

## Migration Plan

Release the publisher, dump the database, run a dry run of the first publication, review, publish. Rollback with the revert command or the dump.

## Open Questions

None.
