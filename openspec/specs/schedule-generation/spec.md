# Schedule Generation Specification

## Purpose
Generates conflict-free combinations of course schedules from the catalog, given per-subject filtering preferences and required free-time windows, using an in-memory 12x6 hour/day matrix conflict model.

## Requirements

### Requirement: Generate Schedules Endpoint Accepts Preferences and a Result Count
The system SHALL expose `POST /generate-schedules?count=` (authenticated: requires `get_current_user`, like every other user route) accepting a `FilteredCourses` body: `preferencias` (dict of subject name → `SubjectPreference{profesores, codes}`) and optional `freetime` (dict of day name → list of hours that must remain free). `count` SHALL default to 10 and be constrained to the range 1-50.

#### Scenario: No preferences supplied
- **WHEN** `preferencias` is empty
- **THEN** the response is `400 Bad Request` ("No valid preferences were provided")

#### Scenario: Count out of range
- **WHEN** `count` is 0 or 51
- **THEN** the request fails validation (422)

#### Scenario: Unauthenticated request
- **WHEN** a request without a valid Bearer token calls `POST /generate-schedules` and `AUTH_DISABLED` is not `true`
- **THEN** the response is `401 Unauthorized` and no generation runs

#### Scenario: No-auth mode
- **WHEN** `AUTH_DISABLED=true` and a request without a token calls `POST /generate-schedules`
- **THEN** the request is served as the local creator

### Requirement: Per-Subject Filter Logic Is Union-or-Empty-Means-All
The system SHALL filter courses for a given subject as follows: if both `profesores` and `codes` are non-empty, include courses matching EITHER (OR/union); if only one is non-empty, filter by that one; if both are empty, include all courses of that subject.

#### Scenario: Both filters provided
- **WHEN** a subject's preference has `profesores=["Dr. X"]` and `codes=[1001]`
- **THEN** courses taught by "Dr. X" OR bearing code 1001 (or both) are included

#### Scenario: No filters provided
- **WHEN** a subject's preference has empty `profesores` and empty `codes`
- **THEN** all courses of that subject are included

#### Scenario: Subject yields no courses
- **WHEN** a subject's preference matches zero courses in the catalog
- **THEN** generation fails with `400 Bad Request` naming the subject with no matches

### Requirement: Courses and Free Time Are Modeled as 12x6 Matrices
The system SHALL represent each course's occupied hours as a 12-row (hours 7-18, index = hour-7) by 6-column (Monday-Saturday, index 0-5) integer matrix, where each occupied cell holds the course `code` and free cells hold `0`. `freetime` entries SHALL be converted to a same-shaped matrix marking cells that must remain `0`.

#### Scenario: Course occupies a time block
- **WHEN** a course has a schedule block Monday 09:00-11:00
- **THEN** its matrix has `code` in rows for hours 9 and 10 (index 2, 3), column 0 (Monday)

### Requirement: Two Courses Conflict When They Occupy the Same Cell
The system SHALL treat two course matrices as conflicting if any cell is non-zero in both simultaneously, and SHALL exclude any combination producing such a conflict. A combined schedule SHALL also be rejected if it occupies any cell marked as required-free by the `freetime` matrix.

#### Scenario: Overlapping courses excluded
- **WHEN** two candidate courses from different subjects share a non-zero cell
- **THEN** no combination including both courses appears in the results

#### Scenario: Freetime violation excluded
- **WHEN** a combination would occupy an hour/day cell marked required-free in `freetime`
- **THEN** that combination is excluded from the results

### Requirement: Generation Returns Up to Count Randomized, Valid Combinations
The system SHALL build combinations subject-by-subject, shuffling each subject's courses first, capping intermediate combinations at `count * 20` to bound combinatorial growth, and returning exactly `count` results (or fewer if fewer valid combinations exist), sampled randomly when more than `count` are available. Each call MAY return a different result set due to internal randomization (not deterministic across calls).

#### Scenario: Fewer valid combinations than requested count
- **WHEN** only 3 valid combinations exist but `count=10`
- **THEN** exactly 3 results are returned

#### Scenario: No valid combination exists
- **WHEN** every combination conflicts or violates freetime
- **THEN** the response is `404 Not Found` ("No valid schedule combinations were found for the given preferences")

### Requirement: Response Shape Includes Matrix, Labels, and Course Detail
The system SHALL return a list of `ScheduleResponse` objects, each with: `schedule_number` (1-indexed), `courses` (list of `CourseInfo`: subject, code, teacher_name, schedules with day/start_time/end_time/location), `schedule_matrix` (12x6 grid of subject names, empty string for free cells), `hour_labels` (12 strings "7:00".."18:00"), and `day_labels` (["Monday",...,"Saturday"]).

#### Scenario: Successful generation
- **WHEN** at least one valid combination is found
- **THEN** the response is `200 OK` with a list of `ScheduleResponse`, `schedule_matrix` cells showing subject names where occupied and `""` where free

### Requirement: Generation Input Size Is Bounded
The system SHALL reject a `POST /generate-schedules` body with `422` when `preferencias` has more than 12 subjects, any subject name is longer than 100 characters, any subject lists more than 50 `profesores` or more than 50 `codes`, or `freetime` has more than 6 days or more than 12 hours on any day. The check SHALL happen before any database query.

#### Scenario: Too many subjects
- **WHEN** an authenticated client sends 13 subjects in `preferencias`
- **THEN** the response is `422` and no course lookup is made

#### Scenario: Oversized filter list
- **WHEN** one subject lists 51 codes
- **THEN** the response is `422`

#### Scenario: Within limits
- **WHEN** a client sends 12 subjects, each with up to 50 professors and 50 codes
- **THEN** the request is processed normally
