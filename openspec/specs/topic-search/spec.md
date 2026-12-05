# topic-search Specification

## Purpose

Lets students discover subjects by theme or area without knowing their names.

## Requirements

### Requirement: Subjects Are Searchable by Words in Their Data
The system SHALL expose a public paginated subject search over name, keywords, area, attributes and description of the term, ignoring case and diacritics, requiring every query word to match.

#### Scenario: Theme found only in a keyword
- **WHEN** a subject has keyword "machine learning" and the query is "learning"
- **THEN** the subject is returned

#### Scenario: Accents
- **WHEN** the query is "analitica"
- **THEN** subjects containing "Analítica" are returned

### Requirement: Results Are Ranked and Explained
Name matches SHALL rank above keyword matches, which SHALL rank above area, attribute and description matches, and each result SHALL state where it matched.

#### Scenario: Name and description matches
- **WHEN** one subject matches by name and another only by description
- **THEN** the name match comes first

### Requirement: Results Can Be Filtered and Areas Browsed
The system SHALL filter by area, attribute, credits and career, and SHALL list areas with their subject counts so users can browse and select an area from an informative modal dialog within the unified discovery view. A filter on unknown data SHALL exclude subjects lacking it.

#### Scenario: Filter by credits
- **WHEN** filtering by 2 credits
- **THEN** only subjects known to have 2 credits are returned

#### Scenario: Browse areas in modal
- **WHEN** the user opens the area selector in Explore
- **THEN** a modal dialog displays all areas with their codes and subject counts for selection

### Requirement: Search Input Is Bounded
Queries longer than 100 characters or pages over 100 results SHALL be rejected with `422`.

#### Scenario: Very long query
- **WHEN** a 500-character query is sent
- **THEN** the response is `422`

### Requirement: Canonical Subjects Are Indexed Once Across Code Aliases
The term search index SHALL contain one entry per canonical subject, indexing all catalog code aliases belonging to that subject.

#### Scenario: Searching by an alias catalog code
- **WHEN** a canonical subject merges two catalog codes and the user searches for the secondary catalog code
- **THEN** the canonical subject is returned once
