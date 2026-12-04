# Spec Delta

## REMOVED Requirements

### Requirement: Course Code Must Be a Unique 4- or 5-Digit Number
**Reason**: Class numbers repeat across academic terms.
**Migration**: Existing courses are assigned to a term and the code becomes unique within it.

## ADDED Requirements

### Requirement: Course Code Is a 4- or 5-Digit Number Unique Within a Term
The system SHALL reject a course `code` whose string length is not 4 or 5 digits, and SHALL reject creating or updating a course to a `code` already used by another course of the same term.

#### Scenario: Code with wrong digit count
- **WHEN** `POST /courses` is called with `code=123`
- **THEN** the response is `400 Bad Request` ("Code must be a 4- or 5-digit number.")

#### Scenario: Duplicate code in the same term
- **WHEN** a course is created with a code already used in that term
- **THEN** the response is `400 Bad Request` ("Course code already exists")

#### Scenario: Same code in another term
- **WHEN** a course is created with a code used only in a different term
- **THEN** the course is created

### Requirement: Catalog Listing Is Paginated
The system SHALL expose a public `GET /courses` returning a page of course groups for a term, with total count, `page` and `page_size` (default 25, maximum 100), optionally filtered by a text query that ignores case and diacritics.

#### Scenario: Oversized page
- **WHEN** `page_size=500` is requested
- **THEN** the response is `422`

#### Scenario: Query without accents
- **WHEN** `GET /courses?q=fisica` is called and the term offers "Física"
- **THEN** its groups are included

### Requirement: Course Groups Expose Subject, Section and Instructors
Course responses SHALL include the subject catalog code when known, the section, the component, the offering status and all instructors of each schedule block, while keeping the previously returned fields.

#### Scenario: Block with two instructors
- **WHEN** a block has two instructors
- **THEN** both are returned for that block and `teacher_full_name` still holds the primary one

## MODIFIED Requirements

### Requirement: Creating and Modifying Courses Requires the Creator Role
The system SHALL require `get_current_creator` (valid JWT + role `creator`) for `POST /courses`, `POST /courses/bulk`, `PUT /courses/{course_id}`, `DELETE /courses/{course_id}` and activating a term. Read endpoints (`GET /courses`, `GET /courses/all`, `GET /courses/{course_id}`, `GET /terms` and all `/courses/search/*` typeahead routes) require no authentication.

#### Scenario: Viewer attempts to create a course
- **WHEN** an authenticated user with role `viewer` calls `POST /courses`
- **THEN** the response is `403 Forbidden`

#### Scenario: Unauthenticated read
- **WHEN** any client, authenticated or not, calls `GET /courses/all`
- **THEN** the course groups of the active term are returned with `200 OK`

### Requirement: Typeahead and Lookup Search Endpoints
The system SHALL expose public search endpoints under `/courses/search/`: `subjects`, `codes`, `teachers`, `teacher-names` and `locations`. Text queries SHALL ignore letter case and diacritics, results SHALL keep their stored spelling, and typeahead results SHALL be limited to 20. All but `teacher-names` SHALL consider only active groups of the requested term, defaulting to the active term.

#### Scenario: Subject prefix search
- **WHEN** `GET /courses/search/subjects?query=Cal` is called
- **THEN** subjects of the term starting with "Cal" are returned, each with its group count, up to 20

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

#### Scenario: Codes for unknown subject
- **WHEN** `GET /courses/search/codes?subject=Unknown` is called and no course has that exact subject
- **THEN** the response is `404 Not Found`

#### Scenario: Subject only offered in another term
- **WHEN** a subject has groups only in a non-active term and no term is given
- **THEN** it does not appear in the results
