## MODIFIED Requirements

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
