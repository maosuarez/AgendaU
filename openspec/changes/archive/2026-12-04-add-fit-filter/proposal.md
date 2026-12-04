# Proposal

## Why

With thousands of groups, a student cannot tell which ones fit around what they already take without trying them one by one.

## What Changes

- Let the student keep a current selection of groups plus blocked time.
- Evaluate subjects and groups against it: fits, conflicts (and with what), or pending schedule.
- Offer a "only what fits" switch that hides conflicting options without the student having to pick them.

## Capabilities

### New Capabilities
- `schedule-fit`: evaluating catalog options against a selection and blocked time.

### Modified Capabilities

None.

## Impact

- **Order:** after `generalize-conflict-engine`; useful once `add-siga-ingestion` has published.
- **Backend:** new `routers/fit.py` reusing `app/scheduling/`.
- **Frontend:** "My week" selection stored on the device, badges and filter in catalog and generator.
