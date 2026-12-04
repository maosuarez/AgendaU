# Design

## Context

`ScheduleGenerator` maps each course to a 12x6 numpy matrix indexed by `t.hour - 7`; unknown days are skipped and out-of-range hours are discarded, so bad input yields silently wrong results. The frontend repeats the same constants in `lib/schedule.ts`. Saved and shared schedules store the full response as JSON.

## Goals / Non-Goals

**Goals:** correct conflicts on real data; one pure, tested conflict function reused by `add-fit-filter`; old saved data still renders.

**Non-Goals:** optimization or ranking of schedules; enforcing prerequisites; seat availability.

## Decisions

### 1. Interval model
A meeting is `(weekday, start_minute, end_minute, start_date, end_date)`. Two meetings conflict when weekday matches, `start_a < end_b and start_b < end_a`, and the date ranges share that weekday. A missing date range means the whole term.
- *Alternative:* a finer matrix (5-minute cells). It still cannot express dates. Rejected.

### 2. Performance
Precompute a 7-day bitmask per group (5-minute slots) as a quick rejection; compare dates only for pairs whose masks intersect. Keep the existing intermediate cap and shuffle. Order subjects by fewest options first.

### 3. Components
Options for a subject are the cartesian product of one group per component, discarding internally conflicting products. Whether SIGA links a LAB or PRA group to a specific LEC group is not yet known: until a link is stored, any non-conflicting pairing is allowed and the response carries a notice to confirm it in SIGA. `add-siga-ingestion` records links if it finds them, and the generator then honours them.

### 4. Subject keys
`preferencias` stays keyed by subject name. `SubjectPreference` gains an optional `catalog_code`. When a name matches several catalog codes and none is given, the response is `400` listing the candidates.

### 5. Response compatibility
`schedule_matrix`, `hour_labels` and `day_labels` stay. Labels cover at least 07:00-19:00 Monday-Saturday and extend only when a result needs it. A new `blocks` list holds exact times and dates; the frontend renders from it and falls back to the matrix for old saved data.

### 6. Free time
`freetime` keeps its shape. Hour `h` blocks `[h:00, h+1:00)` on that weekday for the whole term.

## Risks / Trade-offs

- [More combinations with components] → caps plus early pruning; benchmark on the five subjects with the most groups.
- [Allowing wider hours lets typos into manual entry] → end after start is still required.
- [Several date ranges make the weekly grid ambiguous] → the block list shows dates; the grid marks cells that are not weekly.

## Migration Plan

Additive revision (`start_date`, `end_date` nullable; `day`, `start_time`, `end_time` nullable). Deploy backend before frontend; the old frontend keeps working with weekly in-range data. Rollback: redeploy the previous build; the columns can stay while no unscheduled rows exist.

## Open Questions

None.
