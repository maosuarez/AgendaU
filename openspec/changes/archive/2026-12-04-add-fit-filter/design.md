# Design

## Context

The conflict core from `generalize-conflict-engine` is pure and reusable. Preferences already persist on the device.

## Goals / Non-Goals

**Goals:** the same verdict as the generator; answers for a page of results in one request.

**Non-Goals:** seat availability; automatic enrollment; storing the selection on the server.

## Decisions

### 1. Server-side evaluation
`POST /catalog/fit` receives `term`, `selected_codes` (at most 20), `freetime` and either `subject_ids` (at most 50) or the listing filters with pagination.
- *Alternative:* evaluate in the browser. It duplicates the rules in TypeScript. Rejected.

### 2. Subject verdict
A subject fits when at least one compatible choice of one group per component exists.

### 3. Filtering before paging
With "only fitting" on, filter first and paginate after, so pages are full. About 1,200 subjects can be evaluated in memory per request; cache the active term's meetings and invalidate on publication.

### 4. Selection storage
Device storage, per term. Codes no longer offered are shown as removed.

## Risks / Trade-offs

- [Slow evaluation on serverless cold start] → measure; precompute weekly masks if needed.
- [Stale offering] → show the publication date.

## Migration Plan

Additive. Rollback by redeploying.

## Open Questions

None.
