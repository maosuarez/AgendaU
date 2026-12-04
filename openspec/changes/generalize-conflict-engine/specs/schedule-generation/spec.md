# Spec Delta

## REMOVED Requirements

### Requirement: Courses and Free Time Are Modeled as 12x6 Matrices
**Reason**: Whole hours between 07:00 and 19:00 without dates cannot represent the offering.
**Migration**: Replaced by time intervals with weekday and date range.

### Requirement: Two Courses Conflict When They Occupy the Same Cell
**Reason**: Cell occupancy no longer exists.
**Migration**: Replaced by the interval overlap rule.

## ADDED Requirements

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

### Requirement: Ambiguous Subject Names Are Reported
When a requested subject name matches several catalog codes in the term and no catalog code is given, the system SHALL answer `400 Bad Request` listing the matching codes.

#### Scenario: Name shared by two codes
- **WHEN** a name used by two catalog codes is requested without a code
- **THEN** the response lists both and no schedule is generated

## MODIFIED Requirements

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
