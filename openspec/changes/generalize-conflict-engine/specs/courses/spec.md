# Spec Delta

## REMOVED Requirements

### Requirement: Schedule Day Must Be a Spanish, Accent-Free Enum Value
**Reason**: The title is wrong (values are English) and Sunday is missing.
**Migration**: Replaced by the seven English day names.

### Requirement: Schedule Time Window Must Fall Within 07:00-19:00 with End After Start
**Reason**: The offering has early, evening and weekend meetings.
**Migration**: Replaced by a time validity rule without a window.

## ADDED Requirements

### Requirement: Schedule Day Is an English Weekday Name
The system SHALL accept only `Monday` through `Sunday` as the day of a manually created or updated schedule block.

#### Scenario: Sunday block
- **WHEN** a course is created with a Sunday block
- **THEN** it is accepted

#### Scenario: Spanish value
- **WHEN** a block's day is `Miercoles`
- **THEN** the response is `400 Bad Request` listing the valid values

### Requirement: Schedule Times and Dates Must Be Consistent
The system SHALL require `start_time` and `end_time` as `HH:MM` with the end after the start. Dates are optional; when given, both SHALL be present and the end date SHALL not precede the start date.

#### Scenario: Evening class
- **WHEN** a block runs 20:00-22:00
- **THEN** it is accepted

#### Scenario: Inverted times
- **WHEN** `end_time` is not after `start_time`
- **THEN** the response is `400 Bad Request`

## MODIFIED Requirements

### Requirement: Schedule Blocks for the Same Course Must Not Overlap on the Same Day
The system SHALL reject a manually created or updated course whose own blocks overlap in time on the same day within overlapping date ranges, using `[start, end)` semantics.

#### Scenario: Two blocks on the same day overlap
- **WHEN** two Monday blocks without dates have intersecting times
- **THEN** the response is `400 Bad Request` ("Overlap between the course's own schedule blocks.")

#### Scenario: Same time in different weeks
- **WHEN** two such blocks have non-overlapping date ranges
- **THEN** the course is accepted

### Requirement: A Teacher Cannot Have Overlapping Schedules Across Different Courses
The system SHALL reject a manually created or updated block that overlaps, on the same day, term and date range, with a block of the same teacher on a different course.

#### Scenario: New course overlaps an existing course by the same teacher
- **WHEN** the teacher already teaches an overlapping slot in the same term and dates
- **THEN** the response is `400 Bad Request` ("Overlap with the teacher's existing schedule.")

#### Scenario: Overlap across terms
- **WHEN** the only overlapping block belongs to another term
- **THEN** the course is accepted
