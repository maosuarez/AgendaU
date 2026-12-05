# Courses Specification

## Purpose
Manages the course catalog: `Course` entities and their `CourseSchedule` time blocks, including single and bulk creation, updates, deletion, and typeahead search endpoints used to build the schedule-generation preferences. All writes are restricted to the `creator` role; reads are public.

## Requirements

### Requirement: Creating and Modifying Courses Requires the Creator Role
The system SHALL require `get_current_creator` (valid JWT + role `creator`) for `POST /courses`, `POST /courses/bulk`, `PUT /courses/{course_id}`, `DELETE /courses/{course_id}` and activating a term. Read endpoints (`GET /courses`, `GET /courses/all`, `GET /courses/{course_id}`, `GET /terms` and all `/courses/search/*` typeahead routes) require no authentication.

#### Scenario: Viewer attempts to create a course
- **WHEN** an authenticated user with role `viewer` calls `POST /courses`
- **THEN** the response is `403 Forbidden`

#### Scenario: Unauthenticated read
- **WHEN** any client, authenticated or not, calls `GET /courses/all`
- **THEN** the course groups of the active term are returned with `200 OK`

### Requirement: Course Requires Subject, Teacher, and At Least One Schedule Block
For courses created or updated manually (`POST /courses`, `POST /courses/bulk`, `PUT /courses/{course_id}`), the system SHALL require a non-blank `subject` (1-100 chars), a non-blank `teacher_name` (1-100 chars, matched or created by normalized name) and 1-10 schedule blocks. Groups published from a catalog snapshot MAY lack an instructor or a scheduled time and MAY have more than 10 blocks. Reading and listing SHALL handle those groups.

#### Scenario: No schedules provided
- **WHEN** `POST /courses` is called with an empty `schedules` array
- **THEN** the response is `400 Bad Request` ("At least one schedule block must be provided.")

#### Scenario: Blank teacher name
- **WHEN** `teacher_name` is empty or whitespace-only
- **THEN** the response is `400 Bad Request` ("A teacher name must be provided.")

#### Scenario: Imported group without instructor
- **WHEN** a published group has no instructor assigned
- **THEN** it is listed with no teacher name and no error occurs

### Requirement: Schedule Blocks for the Same Course Must Not Overlap on the Same Day
The system SHALL reject a manually created or updated course whose own blocks overlap in time on the same day within overlapping date ranges, using `[start, end)` semantics.

#### Scenario: Two blocks on the same day overlap
- **WHEN** two Monday blocks without dates have intersecting times
- **THEN** the response is `400 Bad Request` ("Overlap between the course's own schedule blocks.")

#### Scenario: Same time in different weeks
- **WHEN** two such blocks have non-overlapping date ranges
- **THEN** the course is accepted

### Requirement: A Teacher Cannot Have Overlapping Schedules Across Different Courses
The system SHALL reject a manually created or updated block that overlaps, on the same day, term and date range, with a block of the same teacher on a different course.

#### Scenario: New course overlaps an existing course by the same teacher
- **WHEN** the teacher already teaches an overlapping slot in the same term and dates
- **THEN** the response is `400 Bad Request` ("Overlap with the teacher's existing schedule.")

#### Scenario: Overlap across terms
- **WHEN** the only overlapping block belongs to another term
- **THEN** the course is accepted

### Requirement: Course Update Accepts Partial Fields and Requires at Least One
The system SHALL allow `PUT /courses/{course_id}` to update any subset of `subject`, `code`, `teacher_name`, `schedules`; the request body must include at least one non-null field. When `schedules` is provided and differs (after normalization) from the stored schedules, all existing schedule rows for the course are deleted and replaced, re-running the same day/time/overlap validations (excluding the course being updated from the teacher-overlap check).

#### Scenario: Empty update body
- **WHEN** `CourseUpdate` is submitted with all fields null
- **THEN** validation fails (422) before the handler runs

#### Scenario: Update to nonexistent course
- **WHEN** `course_id` does not match any course
- **THEN** the response is `404 Not Found` ("Course not found")

#### Scenario: Schedules submitted but unchanged
- **WHEN** the submitted `schedules` normalize to the same set of (day, start, end) as the currently stored schedules
- **THEN** the stored schedule rows are left untouched (no delete/recreate, no re-validation)

### Requirement: Bulk Import Validates Each Row Independently with Savepoints
The system SHALL expose `POST /courses/bulk` (creator-only), accepting 1-500 `CourseCreate` items. Each item SHALL be validated and inserted inside its own `SAVEPOINT` (`db.begin_nested()`) using the same validation rules as `POST /courses`; a failing row rolls back only its own savepoint and is recorded in an `errors` list, while valid rows are committed together at the end. The response reports `created_count`, `error_count`, `created` (code, subject), and `errors` (index, code, detail).

#### Scenario: Empty batch
- **WHEN** `POST /courses/bulk` is called with an empty list
- **THEN** the response is `400 Bad Request` ("No courses were submitted for import.")

#### Scenario: Batch exceeds limit
- **WHEN** more than 500 items are submitted
- **THEN** the response is `400 Bad Request` ("Maximum 500 courses per import.")

#### Scenario: Mixed valid and invalid rows
- **WHEN** a batch contains some rows with duplicate codes or invalid days alongside valid rows
- **THEN** the valid rows are created, the invalid rows appear in `errors` with their index and error detail, and the response is `200 OK` with both counts

### Requirement: Deleting a Course Cascades to Its Schedules
The system SHALL allow a creator to `DELETE /courses/{course_id}`, which removes the course and, via ORM cascade, all its `CourseSchedule` rows.

#### Scenario: Delete nonexistent course
- **WHEN** `course_id` does not match any course
- **THEN** the response is `404 Not Found` ("Course not found")

### Requirement: Typeahead and Lookup Search Endpoints
The system SHALL expose public `/courses/search/` endpoints: `subjects`, `codes`, `teachers`, `teacher-names`, and `locations`. Queries ignore case and diacritics, preserve stored spelling, and cap typeahead at 20 results. Active-term filtering applies to all except `teacher-names`. `subjects` returns one canonical entry per normalized name with combined group counts, while `codes` and `teachers` return all groups/teachers of that subject or narrow to an optional `catalog_code`.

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

### Requirement: Bulk Import Row Errors Do Not Expose Internals
In `POST /courses/bulk`, a row that fails a validation rule SHALL report that rule's message as its `detail`. A row that fails with any unexpected error SHALL report the generic detail "Unexpected error while importing this row.", and the exception SHALL be logged server-side and never included in the response.

#### Scenario: Unexpected database error on a row
- **WHEN** inserting a row raises an unexpected exception (for example a driver or integrity error not covered by validation)
- **THEN** that row appears in `errors` with detail "Unexpected error while importing this row.", the exception text does not appear anywhere in the response, and the other rows are still processed

#### Scenario: Validation error keeps its message
- **WHEN** a row has a duplicate course code
- **THEN** that row's `detail` is the duplicate-code validation message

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

### Requirement: Schedule Day Is an English Weekday Name
The system SHALL accept only `Monday` through `Sunday` as the day of a manually created or updated schedule block.

#### Scenario: Sunday block
- **WHEN** a course is created with a Sunday block
- **THEN** it is accepted

#### Scenario: Spanish value
- **WHEN** a block's day is `Miercoles`
- **THEN** the response is `400 Bad Request` listing the valid values

### Requirement: Schedule Times and Dates Must Be Consistent
The system SHALL require `start_time` and `end_time` as `HH:MM` with the end after the start. Dates are optional; when given, both SHALL be present and the end date SHALL not precede the start date.

#### Scenario: Evening class
- **WHEN** a block runs 20:00-22:00
- **THEN** it is accepted

#### Scenario: Inverted times
- **WHEN** `end_time` is not after `start_time`
- **THEN** the response is `400 Bad Request`
