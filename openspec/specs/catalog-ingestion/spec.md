# catalog-ingestion Specification

## Purpose

Brings a university's offering into the catalog from a snapshot file that each installation produces, through a publication that a person reviews, confirms and can revert.

## Requirements

### Requirement: Snapshots Are Validated Before Publication
Publication SHALL be refused when the snapshot is incomplete (an area marked failed or pending, or an area whose reported count differs from its groups) or has duplicate class numbers in a term, malformed values or blocks without a group. Blocks with an end not after the start SHALL be stored without time and reported.

#### Scenario: Incomplete snapshot
- **WHEN** one area is marked failed
- **THEN** publication is refused and the area is named

#### Scenario: Count mismatch
- **WHEN** an area reports more groups than the snapshot lists for it
- **THEN** publication is refused

### Requirement: Publication Requires Reviewed Confirmation
The publisher SHALL show counts of new, changed, unchanged and disappearing groups and SHALL change nothing until the operator confirms. A drop above 20 % of active groups SHALL require an additional confirmation.

#### Scenario: Operator declines
- **WHEN** the operator does not confirm
- **THEN** the catalog is unchanged

### Requirement: Publication Is Atomic, Repeatable and Preserves History
Publication SHALL apply entirely or not at all, SHALL produce no change when repeated with the same snapshot, SHALL keep ids of groups that already exist, SHALL mark disappeared groups inactive instead of deleting them, and SHALL be revertible.

#### Scenario: Same snapshot twice
- **WHEN** a published snapshot is published again
- **THEN** zero groups are created or changed

#### Scenario: Group withdrawn by the university
- **WHEN** a group is absent from a newer complete snapshot
- **THEN** it stops being offered and its comments remain

#### Scenario: Revert
- **WHEN** the operator reverts the last publication
- **THEN** the catalog returns to its previous state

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

### Requirement: Subjects Are Deduplicated by Normalized Name
The system SHALL maintain at most one canonical `Subject` per normalized name (case-, accent-, and extra-whitespace-insensitive), normalizing all-uppercase or all-lowercase names into readable casing and retaining every associated `catalog_code` as an alias of that canonical subject.

#### Scenario: Publication with two catalog codes for the same subject name
- **WHEN** a catalog snapshot defines groups with different catalog codes whose names normalize to "base de datos"
- **THEN** both catalog codes are linked to the same canonical subject and no duplicate subject row is created

#### Scenario: All-uppercase name imported
- **WHEN** a snapshot provides a new subject named "BASE DE DATOS"
- **THEN** the stored canonical subject name is normalized to readable casing ("Base de datos")

#### Scenario: Existing mixed-case spelling preserved
- **WHEN** a subject already exists as "Base de datos" and a snapshot provides "BASE DE DATOS"
- **THEN** the existing readable spelling is preserved
