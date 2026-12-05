# Spec Delta

## Purpose

Brings a university's offering into the catalog from a snapshot file that each installation produces, through a publication that a person reviews, confirms and can revert.

## ADDED Requirements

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
