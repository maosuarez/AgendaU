## MODIFIED Requirements

### Requirement: Generate Schedules Endpoint Accepts Preferences and a Result Count
The system SHALL expose `POST /generate-schedules?count=` (public, no authentication required) accepting a `FilteredCourses` body: `preferencias` (dict of subject name → `SubjectPreference{profesores, codes}`) and optional `freetime` (dict of day name → list of hours that must remain free). `count` SHALL default to 10 and be constrained to the range 1-50.

#### Scenario: No preferences supplied
- **WHEN** `preferencias` is empty
- **THEN** the response is `400 Bad Request` ("No valid preferences were provided")

#### Scenario: Count out of range
- **WHEN** `count` is 0 or 51
- **THEN** the request fails validation (422)

### Requirement: Courses and Free Time Are Modeled as 12x6 Matrices
The system SHALL represent each course's occupied hours as a 12-row (hours 7-18, index = hour-7) by 6-column (Monday-Saturday, index 0-5) integer matrix, where each occupied cell holds the course `code` and free cells hold `0`. `freetime` entries SHALL be converted to a same-shaped matrix marking cells that must remain `0`.

#### Scenario: Course occupies a time block
- **WHEN** a course has a schedule block Monday 09:00-11:00
- **THEN** its matrix has `code` in rows for hours 9 and 10 (index 2, 3), column 0 (Monday)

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
