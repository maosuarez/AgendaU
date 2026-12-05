# Spec Delta

## MODIFIED Requirements

### Requirement: Response Shape Includes Matrix, Labels, and Course Detail
The system SHALL return a list of `ScheduleResponse` objects, each with `schedule_number`, `courses` (subject, code, teacher_name, section, component, credits, schedules), `total_credits` (sum of known credits per unique subject, or `null` if none are known), `blocks`, `schedule_matrix`, `hour_labels`, `day_labels` and `notices`. Multi-component subjects SHALL have their credits counted once in `total_credits`. The labels SHALL cover at least 07:00-19:00 and Monday-Saturday and grow to fit.

#### Scenario: Successful generation
- **WHEN** at least one valid combination is found
- **THEN** the response is `200 OK` with a list of results, `schedule_matrix` cells showing subject names where occupied and `""` where free

#### Scenario: Result inside the usual window
- **WHEN** all meetings are weekdays between 07:00 and 19:00
- **THEN** `hour_labels` and `day_labels` are the same as before this change

#### Scenario: Result with a Sunday meeting
- **WHEN** a selected group meets on Sunday
- **THEN** `day_labels` includes Sunday and the grid has the matching column

#### Scenario: Successful generation with known credits
- **WHEN** a schedule is generated for subjects with 3 and 4 credits, where one subject has both `LEC` and `LAB` components
- **THEN** each `CourseInfo` includes its subject's `credits` and `ScheduleResponse.total_credits` equals `7`

#### Scenario: Subjects without credit metadata
- **WHEN** a schedule is generated for subjects whose `credits` are all `null`
- **THEN** `ScheduleResponse.total_credits` is `null` and each `CourseInfo.credits` is `null`

#### Scenario: Partial credit metadata
- **WHEN** a schedule combines a 3-credit subject and a subject with `null` credits
- **THEN** `ScheduleResponse.total_credits` equals `3` and the unknown subject keeps `credits: null`
