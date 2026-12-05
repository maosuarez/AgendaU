# elective-discovery Specification

## Purpose

Helps students find electives that count for their program and fit their week.

## Requirements

### Requirement: Programs Have Curated Elective Lists
A creator SHALL be able to import, replace and remove categorized elective lists per program. Unknown subject codes SHALL be reported without aborting the import.

#### Scenario: Unknown code
- **WHEN** an imported list has a code absent from the catalog
- **THEN** it is reported and the rest is imported

### Requirement: Student Context Is Not Stored on the Server
Program, passed subjects, missing credits and interests SHALL persist only on the device and SHALL NOT be stored or logged by the server. Grades SHALL never be requested.

#### Scenario: Recommendation request
- **WHEN** a student asks for recommendations
- **THEN** the server uses the data for the response and keeps none of it

### Requirement: Recommendations Respect Fit and History
Recommendations SHALL include only offered subjects of the chosen list that fit the current selection and blocked time and are not marked passed, each with the reasons for its position.

#### Scenario: Passed subject
- **WHEN** a subject is marked passed
- **THEN** it is not recommended

#### Scenario: Nothing fits
- **WHEN** no elective fits
- **THEN** the user is told, with how many were excluded by conflicts

### Requirement: Open Exploration Is Labelled
Without a program list the system SHALL offer fitting subjects and state that their eligibility as electives is not verified.

#### Scenario: Program without list
- **WHEN** the chosen program has no list
- **THEN** results appear with the notice

### Requirement: Combinations Can Target Missing Credits
Given a target number of credits, the system SHALL propose conflict-free sets of electives reaching it without exceeding it by more than 2 credits, using only subjects with known credits.

#### Scenario: Four missing credits
- **WHEN** 4 credits are requested
- **THEN** each proposal totals between 4 and 6 credits
