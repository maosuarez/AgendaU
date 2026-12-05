## MODIFIED Requirements

### Requirement: Results Can Be Filtered and Areas Browsed
The system SHALL filter by area, attribute, credits and career, and SHALL list areas with their subject counts so users can browse and select an area from an informative modal dialog within the unified discovery view. A filter on unknown data SHALL exclude subjects lacking it.

#### Scenario: Filter by credits
- **WHEN** filtering by 2 credits
- **THEN** only subjects known to have 2 credits are returned

#### Scenario: Browse areas in modal
- **WHEN** the user opens the area selector in Explore
- **THEN** a modal dialog displays all areas with their codes and subject counts for selection

## ADDED Requirements

### Requirement: Canonical Subjects Are Indexed Once Across Code Aliases
The term search index SHALL contain one entry per canonical subject, indexing all catalog code aliases belonging to that subject.

#### Scenario: Searching by an alias catalog code
- **WHEN** a canonical subject merges two catalog codes and the user searches for the secondary catalog code
- **THEN** the canonical subject is returned once
