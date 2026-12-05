# Spec Delta

## MODIFIED Requirements

### Requirement: Typeahead and Lookup Search Endpoints
The system SHALL expose public search endpoints under `/courses/search/`: `subjects`, `codes`, `teachers`, `teacher-names` and `locations`. Text queries SHALL ignore letter case and diacritics, results SHALL keep their stored spelling, and typeahead results SHALL be limited to 20. All but `teacher-names` SHALL consider only active groups of the requested term, defaulting to the active term. `subjects` SHALL return one entry per catalog subject with its catalog code, and `codes` and `teachers` SHALL accept an optional catalog code that narrows them to that subject.

#### Scenario: Subject prefix search
- **WHEN** `GET /courses/search/subjects?query=Cal` is called
- **THEN** subjects of the term starting with "Cal" are returned, each with its group count and catalog code, up to 20

#### Scenario: Two subjects share a name
- **WHEN** two catalog subjects are both named "Base de datos" and `GET /courses/search/subjects?query=base` is called
- **THEN** two entries named "Base de datos" are returned, each with its own catalog code and group count

#### Scenario: Codes narrowed by catalog code
- **WHEN** `GET /courses/search/codes?subject=Base de datos&catalog_code=X1` is called
- **THEN** only the groups of the subject with catalog code X1 are returned

#### Scenario: Query without accents finds an accented subject
- **WHEN** the catalog has the subject "Física" and `GET /courses/search/subjects?query=fisica` is called
- **THEN** the response contains "Física"

#### Scenario: Teacher name without accents
- **WHEN** a teacher "Juan Pérez" exists and `GET /courses/search/teacher-names?query=perez` is called
- **THEN** the response contains "Juan Pérez"

#### Scenario: Location substring
- **WHEN** `GET /courses/search/locations?query=418` is called
- **THEN** distinct non-empty locations containing "418" are returned

#### Scenario: Codes and teachers of a subject
- **WHEN** `codes` or `teachers` is called with an exact subject name offered in the term
- **THEN** all its codes, or its distinct teachers, are returned

#### Scenario: Offered subject without professors
- **WHEN** `teachers` is called for a subject offered in the term whose groups have no professor
- **THEN** the response is an empty list

#### Scenario: Codes for unknown subject
- **WHEN** `GET /courses/search/codes?subject=Unknown` is called and no course has that exact subject
- **THEN** the response is `404 Not Found`

#### Scenario: Subject only offered in another term
- **WHEN** a subject has groups only in a non-active term and no term is given
- **THEN** it does not appear in the results
