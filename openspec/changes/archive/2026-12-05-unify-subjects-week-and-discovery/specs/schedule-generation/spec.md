## REMOVED Requirements

### Requirement: Ambiguous Subject Names Are Reported
**Reason**: Subjects sharing a normalized name across multiple catalog codes are now unified into one canonical subject rather than treated as ambiguous separate subjects.
**Migration**: Existing duplicate subjects are merged by normalized name and their catalog codes are retained as aliases; schedule generation automatically combines all active groups of the canonical subject.

## ADDED Requirements

### Requirement: Merged Subject Names Combine All Catalog Groups
When a requested subject matches a canonical subject with multiple catalog code aliases, schedule generation SHALL combine all active groups across those catalog codes into that subject's group pool, ignoring case and diacritic differences in the requested name.

#### Scenario: Name shared by two catalog codes
- **WHEN** groups from two catalog codes share the normalized name "Base de datos" and the user generates schedules for "Base de datos"
- **THEN** generation succeeds using the combined active groups from both catalog codes

#### Scenario: Case-insensitive subject matching
- **WHEN** a request specifies "BASE DE DATOS" and the canonical subject is stored as "Base de datos"
- **THEN** generation resolves the canonical subject and builds schedules normally
