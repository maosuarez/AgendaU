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
Program list choice, missing credits and interests SHALL persist only on the device and SHALL NOT be stored or logged by the server. The study plan and passed plan items a user saves to their profile SHALL be stored with the profile (see `profile-curriculum`); passed subjects marked only in the elective explorer SHALL stay on the device. Grades SHALL never be requested.

#### Scenario: Recommendation request
- **WHEN** a student asks for recommendations
- **THEN** the server uses the data for the response and keeps none of it

#### Scenario: Passed in the profile's plan
- **WHEN** a signed-in student has a subject passed in their profile's study plan
- **THEN** the elective explorer treats it as passed without it being marked on the device

### Requirement: Recommendations Respect Fit and History
Recommendations SHALL include only offered subjects that fit at least one valid combination of the student's current Generator selection and blocked time and are not marked passed or already in the Generator selection, each with the reasons for its position. In open/plan-based elective mode, eligible subjects SHALL exclude every subject present in the student's saved study plan (`Curriculum`) and every subject with published prerequisites (`prerequisites` or `prerequisite_codes`).

#### Scenario: Study plan subject excluded
- **WHEN** a subject belongs to the student's saved study plan
- **THEN** it is excluded from elective recommendations

#### Scenario: Subject with prerequisites excluded
- **WHEN** a subject has published prerequisites or prerequisite codes
- **THEN** it is excluded from elective recommendations

#### Scenario: Passed subject
- **WHEN** a subject is marked passed
- **THEN** it is not recommended

#### Scenario: Nothing fits
- **WHEN** no elective fits
- **THEN** the user is told, with how many were excluded by conflicts

### Requirement: Open Exploration Is Labelled
Explore and Electives SHALL share a unified discovery interface. Without a saved study plan (and without a selected curated program list), elective mode SHALL offer prerequisite-free fitting subjects and state that study-plan exclusions are not active until a plan is saved in the Profile.

#### Scenario: Program without list
- **WHEN** the chosen program has no list
- **THEN** results appear with the notice

#### Scenario: No study plan saved
- **WHEN** the student opens Electives mode without a saved study plan or curated program list
- **THEN** prerequisite-free fitting subjects appear with an informational notice pointing to the Profile study plan

#### Scenario: Redirect from legacy Electives route
- **WHEN** a student navigates to `/electives`
- **THEN** they are directed to the unified discovery view in Electives mode

### Requirement: Combinations Can Target Missing Credits
Given a target number of credits, the system SHALL propose conflict-free sets of electives reaching it without exceeding it by more than 2 credits, using only subjects with known credits.

#### Scenario: Four missing credits
- **WHEN** 4 credits are requested
- **THEN** each proposal totals between 4 and 6 credits
