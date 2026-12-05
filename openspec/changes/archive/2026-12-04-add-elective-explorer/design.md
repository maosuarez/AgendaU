# Design

## Context

Which subjects count as electives for a program is curriculum data that each university publishes in its own way (study plans, PDFs, advisers' lists). The project stays university-agnostic: it defines a file format and an import, not a reader for any source.

## Goals / Non-Goals

**Goals:** useful suggestions with the least personal data.

**Non-Goals:** reading registrar systems or student records; reading or storing grades; certifying degree progress; opaque ranking.

## Decisions

### 1. Lists are curated catalog data
A creator imports a program file: `{"code", "name", "version"?, "categories": [{"name", "required_credits"?, "codes": [...]}]}` (catalog codes as in the snapshot). Importing a program replaces its previous list. Codes absent from the catalog are reported and skipped.
- *Alternative:* import each student's academic record. It carries grades. Rejected.

### 2. Student context stays on the device
Program, passed codes, missing credits and interests are stored in `localStorage` and sent only in the request body, which the server neither stores nor logs.

### 3. Explainable ranking
Filter: in the list (or category), offered in the term, fits the selection and blocked time, not passed, not already selected. Order: theme match (topic search score of the interests), then fewer extra days on campus, then credit fit. Each result states its reasons and the groups that fit.

### 4. Open mode
Without a program list, recommend among all fitting subjects and say eligibility is not verified.

### 5. Credit-target combinations
Search sets of fitting candidates with known credits whose total is between the target and target + 2, choosing one conflict-free option per subject with the scheduling engine. Caps: the 30 best-ranked candidates, at most 4 subjects per set, 10 proposals, and a 2 s deadline.

## Risks / Trade-offs

- [Lists go out of date] → show program, version and import date.
- [Believing eligibility is guaranteed] → visible notice and prerequisite text.

## Migration Plan

Additive Alembic revision. Rollback by downgrade.

## Open Questions

None.
