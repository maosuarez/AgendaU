## ADDED Requirements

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
