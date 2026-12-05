# schedule-fit Specification

## Purpose

Tells a student which subjects and groups are compatible with what they already chose and the time they keep free.

## Requirements

### Requirement: Options Are Classified Against the Current Selection
For each evaluated group or subject the system SHALL answer `fits`, `conflicts` or `pending` (no scheduled time), using the same conflict rules as schedule generation against the student's current Generator selection (`courses` with optional professor/code filters and `selected_codes`) and blocked free time. A candidate fits when it is compatible with at least one valid conflict-free combination of the student's current selection and blocked free time.

#### Scenario: Conflicting group
- **WHEN** a group overlaps every valid combination of the current selection
- **THEN** it is `conflicts` and names a clashing group and time

#### Scenario: Fits at least one Generator option
- **WHEN** the student has a flexible course with two sections in the Generator and a candidate fits with one of them without overlapping blocked time
- **THEN** the candidate is classified as `fits`

#### Scenario: Blocked time
- **WHEN** a group overlaps blocked time only
- **THEN** it is `conflicts` and says it is the blocked time

### Requirement: A Subject Fits Only With All Its Components
A subject SHALL be reported as fitting only when a compatible choice of one group for every component exists.

#### Scenario: Lecture fits but no laboratory does
- **WHEN** every LAB group conflicts
- **THEN** the subject does not fit

### Requirement: Non-Fitting Options Can Be Hidden
The user SHALL be able to show only fitting options without selecting them, and pages SHALL be filled from the filtered set.

#### Scenario: Filter on
- **WHEN** "only what fits" is enabled
- **THEN** conflicting subjects and groups are not listed and pending ones are shown only if the user includes them

### Requirement: The Selection Stays on the Device
The student's Generator selection (courses with optional professor/section filters) and blocked free time SHALL act as the single unified "My week" state persisted on the device per term. Adding a subject or section from Courses or Explore SHALL create or update a standard Generator course card rather than a separate pinned-only card.

#### Scenario: Reload
- **WHEN** the page is reloaded
- **THEN** the Generator selection and free time remain applied across Courses, Explore, and Generate

#### Scenario: Adding from Courses or Explore
- **WHEN** a student adds a subject or section to their week from Courses or Explore
- **THEN** it appears as a standard course card in the Generator

### Requirement: Evaluation Requests Are Bounded
The system SHALL require authentication and reject more than 20 selected groups, more than 12 Generator courses, or more than 50 explicit subjects with `422`.

#### Scenario: Too many selected groups
- **WHEN** 21 codes are sent
- **THEN** the response is `422`

#### Scenario: Too many Generator courses
- **WHEN** 13 Generator courses are sent
- **THEN** the response is `422`
