## MODIFIED Requirements

### Requirement: Typeahead and Lookup Search Endpoints
The system SHALL expose public search endpoints: `GET /courses/search/subjects?query=` (prefix match, grouped with counts, limit 20), `GET /courses/search/codes?subject=` (exact subject match, all codes, 404 if none), `GET /courses/search/teachers?subject=` (exact subject match, distinct teachers, 404 if none), `GET /courses/search/teacher-names?query=` (substring match, limit 20), and `GET /courses/search/locations?query=` (substring match on non-null/non-empty locations, distinct, limit 20). The `query` matches of `subjects`, `teacher-names` and `locations` SHALL ignore both letter case and diacritics (e.g. "calculo", "CÁLCULO" and "cálculo" are equivalent), and results SHALL be returned with their stored spelling. `GET /subjects` returns all distinct subject names; `GET /subjects/{subject}/details` returns codes and teachers for a subject (404 if not found).

#### Scenario: Subject prefix search
- **WHEN** `GET /courses/search/subjects?query=Cal` is called
- **THEN** subjects starting with "Cal" (case- and accent-insensitive) are returned, each with its course count, up to 20 results

#### Scenario: Query without accents finds an accented subject
- **WHEN** the catalog has the subject "Física" and `GET /courses/search/subjects?query=fisica` is called
- **THEN** the response contains "Física"

#### Scenario: Teacher name without accents
- **WHEN** a teacher "Juan Pérez" exists and `GET /courses/search/teacher-names?query=perez` is called
- **THEN** the response contains "Juan Pérez"

#### Scenario: Codes for unknown subject
- **WHEN** `GET /courses/search/codes?subject=Unknown` is called and no course has that exact subject
- **THEN** the response is `404 Not Found`
