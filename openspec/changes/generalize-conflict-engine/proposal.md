# Proposal

## Why

The generator models a week as a 12x6 grid of whole hours (07:00-19:00, Monday-Saturday) with no dates and one group per subject. In the 2027-1 offering, 38 groups have blocks outside that window, 15 use fractions of an hour, there are Sunday blocks, 267 groups have several date ranges and 102 subjects have several components. With that data the generator would silently return wrong schedules.

## What Changes

- **BREAKING** (internal model): replace the hour matrix with time intervals that carry weekday and date range.
- Generate one group for each component of a requested subject.
- Accept any time of day and all seven weekdays.
- Keep unscheduled blocks ("to be determined") and flag them instead of dropping them.
- Keep the response fields; the grid grows when needed and a precise block list is added.
- Schedules saved before this change keep rendering.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `schedule-generation`: conflict model, components, filters, response shape and input bounds.
- `courses`: allowed days and times, and date-aware overlap rules.
- `localization-policy`: Sunday joins the accepted day names.
- `saved-schedules`: previously saved schedules stay viewable.

## Impact

- **Order:** after `add-term-aware-catalog`. Must be released before `add-siga-ingestion` publishes data.
- **Backend:** `routers/schedule.py` (logic moves to a pure `app/scheduling/` module), `schemas/schedule.py`, `routers/courses.py`; Alembic revision adding block dates and allowing null day and times. `numpy` can be removed.
- **Frontend:** `lib/schedule.ts`, `free-time-grid.tsx`, `schedule-display.tsx`, `mini-week.tsx`, `course-form.tsx`.
