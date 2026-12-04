# academic-terms Specification

## Purpose

Separates the catalog by academic period so that several semesters can coexist and users work on the current one by default.

## Requirements

### Requirement: Courses Belong to an Academic Term
The system SHALL associate every course group with exactly one academic term identified by a code such as `2027-1`.

#### Scenario: Same class number in two terms
- **WHEN** a group with code 5065 exists in `2027-1` and another with code 5065 is created in `2027-2`
- **THEN** both are stored and neither overwrites the other

### Requirement: Exactly One Term Is Active
The system SHALL keep at most one term marked active, SHALL let a creator change it, and SHALL expose the list of terms and the active one publicly.

#### Scenario: Activating another term
- **WHEN** a creator activates `2027-2`
- **THEN** `2027-1` stops being active in the same operation

#### Scenario: Viewer tries to change the active term
- **WHEN** a viewer requests to activate a term
- **THEN** the response is `403 Forbidden`

### Requirement: Reads Default to the Active Term
Catalog listings, lookup searches and schedule generation SHALL use the active term when no term is given, and SHALL use the given term otherwise.

#### Scenario: No term given
- **WHEN** a client lists courses without a term
- **THEN** only groups of the active term are returned

#### Scenario: Unknown term
- **WHEN** a client asks for a term that does not exist
- **THEN** the response is `404 Not Found`

### Requirement: Upgrading Preserves Existing User Data
Upgrading an existing installation SHALL keep every course id, comment, saved schedule and shared schedule, and SHALL assign existing courses to a term.

#### Scenario: Comment survives the upgrade
- **WHEN** an installation with a comment on a course is upgraded
- **THEN** the comment is still listed for the same course id

#### Scenario: Existing local database
- **WHEN** a local installation with data created before this change starts the new version
- **THEN** the schema is upgraded automatically and the data remains
