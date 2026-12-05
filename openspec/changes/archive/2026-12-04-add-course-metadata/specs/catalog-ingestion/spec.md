# Spec Delta

## ADDED Requirements

### Requirement: Snapshots May Carry Subject Details
A snapshot SHALL accept, per subject catalog code, optional credits, description, attributes, prerequisite text and prerequisite codes, and an optional label per area. Snapshots without them SHALL remain valid. Details for a code with no group in the snapshot SHALL be reported and ignored, and out-of-range values SHALL refuse publication.

#### Scenario: Snapshot without details
- **WHEN** a snapshot has no `subjects` section
- **THEN** it validates and publishes as before

#### Scenario: Invalid credits
- **WHEN** a subject entry has credits outside 0–60
- **THEN** publication is refused and the subject is named

### Requirement: Imports Never Overwrite Manual Edits
Publishing details SHALL update only values whose source is the catalog, SHALL leave values unchanged when the snapshot omits them, and SHALL be undone by reverting the publication.

#### Scenario: Curated description
- **WHEN** a creator edited a description and a new snapshot is published
- **THEN** the edited description remains

#### Scenario: Revert restores details
- **WHEN** a publication that changed credits is reverted
- **THEN** the previous credits are restored
