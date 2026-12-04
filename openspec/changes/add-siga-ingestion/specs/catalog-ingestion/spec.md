# Spec Delta

## Purpose

Brings the university offering into the catalog through a repeatable process that a person starts, supervises and approves.

## ADDED Requirements

### Requirement: Extraction Is Always Supervised
The extraction tool SHALL open a visible browser, SHALL wait for the operator to sign in and confirm, and SHALL refuse to run without an interactive terminal.

#### Scenario: Run from a scheduler
- **WHEN** the tool starts without an interactive terminal
- **THEN** it exits with an error before opening SIGA

### Requirement: Credentials Are Never Handled
The tool SHALL NOT ask for, read, store or log SIGA credentials or session cookies.

#### Scenario: Run finishes
- **WHEN** a run ends or is interrupted
- **THEN** no credential or session data remains in its output directory

### Requirement: Extraction Is Read Only
The tool SHALL only search and read, and SHALL NOT use any enrollment, cart or planner action.

#### Scenario: Result page with select buttons
- **WHEN** results offer to select a class
- **THEN** the tool does not activate it

### Requirement: Each Area Is Verified
An area SHALL be recorded as complete only when the parsed groups belong to that area and their number equals the count SIGA reports, or SIGA explicitly reports no results for that search.

#### Scenario: Stale message from the previous search
- **WHEN** a message left by an earlier search is still shown
- **THEN** it is not taken as the answer for the current area

#### Scenario: Count mismatch
- **WHEN** parsed rows differ from the reported count
- **THEN** the area is marked failed and the snapshot is marked incomplete

### Requirement: Runs Can Be Resumed
The tool SHALL save progress after each area and SHALL resume without repeating verified areas.

#### Scenario: Session expires
- **WHEN** SIGA asks to sign in again during a run
- **THEN** the tool pauses, the operator signs in, and extraction continues with the pending area

### Requirement: Snapshots Are Validated Before Publication
Publication SHALL be refused when the snapshot is incomplete or has duplicate class numbers in a term, malformed values or blocks without a group. Blocks with an end not after the start SHALL be stored without time and reported.

#### Scenario: Incomplete snapshot
- **WHEN** one area failed
- **THEN** publication is refused and the area is named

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
