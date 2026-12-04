# Design

## Context

A subject detail page exposes `DERIVED_CRSECAT_UNITS_RANGE$0` (credits), `DERIVED_CRSECAT_DESCR254A$0` (enrollment condition, for example "REQUIERE: FISICA MECANICA"), `DERIVED_CRSECAT_SSR_CRSE_ATTR_LONG$0` (attributes) and `SSR_CRSE_OFF_VW_DESCRLONG$0` (description). The description can merely repeat the name. These ids were seen through the planner; the catalog browser (A-Z index, areas) is the entry point to verify. About 1,236 subjects at roughly 15 s each is about 5 hours.

## Goals / Non-Goals

**Goals:** complete data over several supervised sessions; clear provenance.

**Non-Goals:** enforcing prerequisites; reading student records; generating text with a model inside the application.

## Decisions

### 1. Try bulk classification first
Class search offers an "attribute" criterion. Spike: if one search per attribute value returns its subjects, use it and visit detail pages only for text fields.

### 2. Batches by area
`siga details --area PROCIND` resumes and skips subjects read within the current term unless `--refresh`.

### 3. Provenance
Each value has a source (`siga`, `manual`, `suggested`). Import writes only `siga` values. Display prefers `manual`.

### 4. Prerequisites
Store the original text. Link a name to a subject only on a unique accent-insensitive match; otherwise show text only.

### 5. Area
Derived from the subject area code and label of the catalog; attributes are stored as received.

## Risks / Trade-offs

- [Five hours of supervision] → prioritize areas students use; partial data is valid.
- [Poor descriptions] → manual and suggested keywords with review.

## Migration Plan

Additive tables. Rollback leaves them unused.

## Open Questions

None.
