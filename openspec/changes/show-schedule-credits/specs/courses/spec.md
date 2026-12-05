# Spec Delta

## MODIFIED Requirements

### Requirement: Typeahead and Lookup Search Endpoints
The system SHALL expose public `/courses/search/` endpoints: `subjects`, `codes`, `teachers`, `teacher-names`, and `locations`. Queries ignore case and diacritics, preserve stored spelling, and cap typeahead at 20 results. Active-term filtering applies to all except `teacher-names`. `subjects` returns one canonical entry per normalized name with combined group counts and optional `credits`, while `codes` and `teachers` return all groups/teachers or narrow by `catalog_code`.

#### Scenario: Subject prefix search
- **WHEN** `GET /courses/search/subjects?query=Cal` is called
- **THEN** subjects of the term starting with "Cal" are returned, each with its group count and primary catalog code, up to 20

#### Scenario: Two subjects share a name
- **WHEN** two catalog codes are both named "Base de datos" and `GET /courses/search/subjects?query=base` is called
- **THEN** a single canonical entry named "Base de datos" is returned with the combined group count across both catalog codes

#### Scenario: Codes narrowed by catalog code
- **WHEN** `GET /courses/search/codes?subject=Base de datos&catalog_code=X1` is called
- **THEN** only the groups of the subject linked to catalog code X1 are returned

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
- **WHEN** `codes` or `teachers` is called with a subject name offered in the term (ignoring case and accents)
- **THEN** all its codes, or its distinct teachers, across all catalog code aliases of that subject are returned

#### Scenario: Offered subject without professors
- **WHEN** `teachers` is called for a subject offered in the term whose groups have no professor
- **THEN** the response is an empty list

#### Scenario: Codes for unknown subject
- **WHEN** `GET /courses/search/codes?subject=Unknown` is called and no course has that subject
- **THEN** the response is `404 Not Found`

#### Scenario: Subject only offered in another term
- **WHEN** a subject has groups only in a non-active term and no term is given
- **THEN** it does not appear in the results

#### Scenario: Subject search includes credits
- **WHEN** a subject in the active term has `credits = 3` and `GET /courses/search/subjects?query=...` is called
- **THEN** the matching `SubjectOption` includes `credits: 3`

#### Scenario: Subject search with unknown credits
- **WHEN** a subject in the active term has `credits = null` and `GET /courses/search/subjects?query=...` is called
- **THEN** the matching `SubjectOption` includes `credits: null`
