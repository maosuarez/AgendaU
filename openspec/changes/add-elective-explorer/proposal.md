# Proposal

## Why

Students who finished their standard courses mostly need electives, and today they must know which subjects count and then test each against their week.

## What Changes

- Hold elective and emphasis lists per academic program.
- Let a student choose their program and mark subjects already passed, kept on their device.
- Recommend electives that fit their free time and missing credits, with themes of interest.

## Capabilities

### New Capabilities
- `elective-discovery`: program elective lists and personalized, privacy-preserving recommendations.

### Modified Capabilities

None.

## Impact

- **Order:** after `add-fit-filter`, `add-course-metadata` and `add-topic-search`.
- **Code:** models `programs`, `program_electives`; import of lists; recommendation endpoint; electives page.
