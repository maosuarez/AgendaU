# Spec Delta

## MODIFIED Requirements

### Requirement: Course Requires Subject, Teacher, and At Least One Schedule Block
For courses created or updated manually (`POST /courses`, `POST /courses/bulk`, `PUT /courses/{course_id}`), the system SHALL require a non-blank `subject` (1-100 chars), a non-blank `teacher_name` (1-100 chars, matched or created by normalized name) and 1-10 schedule blocks. Groups published from a catalog snapshot MAY lack an instructor or a scheduled time and MAY have more than 10 blocks. Reading and listing SHALL handle those groups.

#### Scenario: No schedules provided
- **WHEN** `POST /courses` is called with an empty `schedules` array
- **THEN** the response is `400 Bad Request` ("At least one schedule block must be provided.")

#### Scenario: Blank teacher name
- **WHEN** `teacher_name` is empty or whitespace-only
- **THEN** the response is `400 Bad Request` ("A teacher name must be provided.")

#### Scenario: Imported group without instructor
- **WHEN** a published group has no instructor assigned
- **THEN** it is listed with no teacher name and no error occurs
