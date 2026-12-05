# Schedule Generation Specification

## Purpose
Generates conflict-free combinations of course schedules from the catalog, given per-subject filtering preferences and required free-time windows, comparing meetings as dated time intervals (weekday, start and end time, optional date range).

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
The system SHALL filter the groups of a subject as follows: if both `profesores` and `codes` are non-empty, include groups matching EITHER; if only one is non-empty, filter by that one; if both are empty, include all groups. A professor matches any instructor of the group. The filter SHALL restrict only the components in which at least one group matches; the other components keep all their groups.

#### Scenario: Both filters provided
- **WHEN** a preference has `profesores=["Dr. X"]` and `codes=[1001]`
- **THEN** groups taught by "Dr. X" or bearing code 1001 are included

#### Scenario: No filters provided
- **WHEN** both lists are empty
- **THEN** all groups of the subject are included

#### Scenario: Filter names only a lecture
- **WHEN** `codes` holds one LEC group of a subject that also has LAB groups
- **THEN** that LEC group is used and every LAB group stays eligible

#### Scenario: Subject yields no courses
- **WHEN** the filter matches no group in any component of a subject
- **THEN** generation fails with `400 Bad Request` naming the subject

### Requirement: Generation Returns Up to Count Randomized, Valid Combinations
The system SHALL build combinations subject-by-subject, shuffling each subject's courses first, capping intermediate combinations at `count * 20` to bound combinatorial growth, and returning exactly `count` results (or fewer if fewer valid combinations exist), sampled randomly when more than `count` are available. Each call MAY return a different result set due to internal randomization (not deterministic across calls).

#### Scenario: Fewer valid combinations than requested count
- **WHEN** only 3 valid combinations exist but `count=10`
- **THEN** exactly 3 results are returned

#### Scenario: No valid combination exists
- **WHEN** every combination conflicts or violates freetime
- **THEN** the response is `404 Not Found` ("No valid schedule combinations were found for the given preferences")

### Requirement: Response Shape Includes Matrix, Labels, and Course Detail
The system SHALL return a list of `ScheduleResponse` objects, each with `schedule_number`, `courses` (subject, code, teacher_name, section, component, schedules with day, times, dates and location), `blocks` (exact day, start, end, dates and course code), `schedule_matrix`, `hour_labels`, `day_labels` and `notices`. The labels SHALL cover at least 07:00-19:00 and Monday-Saturday and SHALL extend when a meeting falls outside that range.

#### Scenario: Successful generation
- **WHEN** at least one valid combination is found
- **THEN** the response is `200 OK` with a list of results, `schedule_matrix` cells showing subject names where occupied and `""` where free

#### Scenario: Result inside the usual window
- **WHEN** all meetings are weekdays between 07:00 and 19:00
- **THEN** `hour_labels` and `day_labels` are the same as before this change

#### Scenario: Result with a Sunday meeting
- **WHEN** a selected group meets on Sunday
- **THEN** `day_labels` includes Sunday and the grid has the matching column

### Requirement: Generation Input Size Is Bounded
The system SHALL reject a `POST /generate-schedules` body with `422` when `preferencias` has more than 12 subjects, any subject name is longer than 255 characters, any subject lists more than 50 `profesores` or more than 50 `codes`, or `freetime` has more than 7 days or more than 24 hours on any day. The check SHALL happen before any database query.

#### Scenario: Too many subjects
- **WHEN** an authenticated client sends 13 subjects
- **THEN** the response is `422` and no course lookup is made

#### Scenario: Oversized filter list
- **WHEN** one subject lists 51 codes
- **THEN** the response is `422`

#### Scenario: Within limits
- **WHEN** a client sends 12 subjects, each with up to 50 professors and 50 codes
- **THEN** the request is processed normally

### Requirement: Meetings Are Compared as Dated Time Intervals
The system SHALL treat two meetings as conflicting only when they fall on the same weekday, their `[start, end)` times overlap and their date ranges share at least one date of that weekday. A meeting without a date range SHALL be treated as spanning the whole term. A combination with any conflict SHALL be excluded.

#### Scenario: Same time on different date ranges
- **WHEN** two Monday 09:00-11:00 meetings run in non-overlapping date ranges
- **THEN** they do not conflict

#### Scenario: Back-to-back meetings
- **WHEN** one meeting ends at 11:00 and another starts at 11:00 the same day
- **THEN** they do not conflict

#### Scenario: Half-hour overlap
- **WHEN** meetings run 09:00-10:30 and 10:00-11:00 on the same day and dates
- **THEN** they conflict

#### Scenario: Evening meeting
- **WHEN** two groups overlap between 20:00 and 22:00
- **THEN** no combination includes both

### Requirement: One Group Is Chosen per Component
For each requested subject, the system SHALL include exactly one group of every component the subject offers in the term, and SHALL honour a stored link between groups of different components. When links are unknown, the result SHALL carry a notice that the pairing must be confirmed in SIGA.

#### Scenario: Lecture and laboratory
- **WHEN** a subject offers LEC and LAB groups
- **THEN** every result contains one LEC and one LAB group of it, with no conflict between them

#### Scenario: No compatible pair
- **WHEN** every LEC group conflicts with every LAB group
- **THEN** the response is `404 Not Found` naming that subject

### Requirement: Unscheduled Meetings Are Flagged
A group with meetings lacking day or time SHALL remain eligible, SHALL never cause a conflict through those meetings, and SHALL be flagged in the result.

#### Scenario: Group to be determined
- **WHEN** a selected group has a meeting without day and time
- **THEN** the result lists it as pending schedule

### Requirement: Blocked Free Time Excludes Overlapping Groups
Each `freetime` hour SHALL block that full hour on that weekday for the whole term, and combinations overlapping it SHALL be excluded.

#### Scenario: Partial overlap with blocked hour
- **WHEN** Monday hour 10 is blocked and a group meets Monday 10:30-12:00
- **THEN** combinations with that group are excluded

### Requirement: Merged Subject Names Combine All Catalog Groups
When a requested subject matches a canonical subject with multiple catalog code aliases, schedule generation SHALL combine all active groups across those catalog codes into that subject's group pool, ignoring case and diacritic differences in the requested name.

#### Scenario: Name shared by two catalog codes
- **WHEN** groups from two catalog codes share the normalized name "Base de datos" and the user generates schedules for "Base de datos"
- **THEN** generation succeeds using the combined active groups from both catalog codes

#### Scenario: Case-insensitive subject matching
- **WHEN** a request specifies "BASE DE DATOS" and the canonical subject is stored as "Base de datos"
- **THEN** generation resolves the canonical subject and builds schedules normally
