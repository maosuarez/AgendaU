# schedule-fit Specification

## Purpose

Tells a student which subjects and groups are compatible with what they already chose and the time they keep free.

## Requirements

### Requirement: Options Are Classified Against the Current Selection
For each evaluated group the system SHALL answer `fits`, `conflicts` or `pending` (no scheduled time), using the same conflict rules as schedule generation.

#### Scenario: Conflicting group
- **WHEN** a group overlaps a selected group
- **THEN** it is `conflicts` and names the group and time it clashes with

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
The current selection and blocked time SHALL persist on the device per term and SHALL NOT require saving a schedule.

#### Scenario: Reload
- **WHEN** the page is reloaded
- **THEN** the selection is still applied

### Requirement: Evaluation Requests Are Bounded
The system SHALL require authentication and reject more than 20 selected groups or 50 explicit subjects with `422`.

#### Scenario: Too many selected groups
- **WHEN** 21 codes are sent
- **THEN** the response is `422`
