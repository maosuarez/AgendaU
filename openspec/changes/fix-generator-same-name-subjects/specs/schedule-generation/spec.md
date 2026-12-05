# Spec Delta

## MODIFIED Requirements

### Requirement: Ambiguous Subject Names Are Reported
When a requested subject name matches several catalog codes in the term and no catalog code is given, the system SHALL answer `400 Bad Request` listing the matching codes. The generator interface SHALL send the catalog code of the subject the user picked, so a name shared by several codes can be generated.

#### Scenario: Name shared by two codes
- **WHEN** a name used by two catalog codes is requested without a code
- **THEN** the response lists both and no schedule is generated

#### Scenario: User picks one of two same-name subjects
- **WHEN** the user picks "Base de datos (X1)" in the generator search and generates
- **THEN** the request carries catalog code X1 and schedules use only that subject's groups
