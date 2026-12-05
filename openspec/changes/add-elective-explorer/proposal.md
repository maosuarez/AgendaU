# Proposal

## Why

Students who finished their standard courses mostly need electives, and today they must know which subjects count and then test each against their week.

## What Changes

- Hold categorized elective lists per academic program, imported by creators from a generic file that each installation prepares from its own curriculum documents.
- Let a student choose their program and mark subjects already passed, kept on their device.
- Recommend electives that fit their week and missing credits, with themes of interest, and propose credit-target combinations.

## Capabilities

### New Capabilities
- `elective-discovery`: program elective lists and personalized, privacy-preserving recommendations.

### Modified Capabilities

None.

## Impact

- **Order:** after `add-fit-filter` (archived), `add-course-metadata` and `add-topic-search`.
- **Code:** models `programs`, `program_electives`; `PUT/DELETE /programs/{code}`, `GET /programs`; `POST /electives/recommend`, `POST /electives/combinations`; electives page.
