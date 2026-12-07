# Spec Delta

## MODIFIED Requirements

### Requirement: Recommendations Respect Fit and History
Recommendations SHALL include only offered subjects not marked passed (on the device, in the user's saved plan, or as an extra passed subject) or already in the Generator selection, each with the reasons for its position. By default only subjects that fit at least one valid combination of the current Generator selection and blocked time SHALL be included. In open mode, eligible subjects SHALL exclude every subject of the student's saved study plan and every subject with published prerequisites.

#### Scenario: Study plan subject excluded
- **WHEN** a subject belongs to the student's saved study plan
- **THEN** it is excluded from elective recommendations

#### Scenario: Subject with prerequisites excluded
- **WHEN** a subject has published prerequisites or prerequisite codes
- **THEN** it is excluded from elective recommendations

#### Scenario: Passed subject
- **WHEN** a subject is marked passed
- **THEN** it is not recommended

#### Scenario: Extra passed subject in the profile
- **WHEN** a signed-in student recorded a subject as an extra passed subject in their profile
- **THEN** it is not recommended, even if the device has no passed marks

#### Scenario: Nothing fits
- **WHEN** no elective fits
- **THEN** the user is told, with how many were excluded by conflicts

## ADDED Requirements

### Requirement: Non-Fitting Electives Can Be Shown
The student SHALL be able to turn off "only what fits my week" in Electives mode; eligible subjects that conflict or have no scheduled time SHALL then be listed after the fitting ones, each with its verdict. Credit combinations SHALL always use fitting subjects only.

#### Scenario: Showing non-fitting electives
- **WHEN** "only what fits my week" is off
- **THEN** fitting electives are listed first, followed by clashing and unscheduled ones marked with their verdict

#### Scenario: Default
- **WHEN** the request does not say otherwise
- **THEN** only fitting electives are listed

### Requirement: Explore Marks Passed Subjects
In Explore's subject list, subjects passed in the student's study plan, recorded as extra passed subjects, or marked passed on the device SHALL still be listed, struck through and labelled as passed.

#### Scenario: Passed subject in search results
- **WHEN** a search returns a subject the student passed in their study plan
- **THEN** it appears struck through with a "Passed" label
