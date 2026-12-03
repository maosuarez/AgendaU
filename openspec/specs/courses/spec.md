# Courses Specification

## Purpose
Manages the course catalog: `Course` entities and their `CourseSchedule` time blocks, including single and bulk creation, updates, deletion, and typeahead search endpoints used to build the schedule-generation preferences. All writes are restricted to the `creator` role; reads are public.

## Requirements

### Requirement: Creating and Modifying Courses Requires the Creator Role
The system SHALL require `get_current_creator` (valid JWT + role `creator`) for `POST /courses`, `POST /courses/bulk`, `PUT /courses/{course_id}`, and `DELETE /courses/{course_id}`. Read endpoints (`GET /courses/all`, `GET /courses/{course_id}`, and all `/courses/search/*` typeahead routes, plus `/subjects` routes) require no authentication.

#### Scenario: Viewer attempts to create a course
- **WHEN** an authenticated user with role `viewer` calls `POST /courses`
- **THEN** the response is `403 Forbidden`

#### Scenario: Unauthenticated read
- **WHEN** any client, authenticated or not, calls `GET /courses/all`
- **THEN** the full course catalog is returned with `200 OK`

### Requirement: Course Code Must Be a Unique 4- or 5-Digit Number
The system SHALL reject a course `code` whose string length is not 4 or 5 digits, and SHALL reject creating or updating a course to a `code` already used by another course.

#### Scenario: Code with wrong digit count
- **WHEN** `POST /courses` is called with `code=123` (3 digits) or `code=123456` (6 digits)
- **THEN** the response is `400 Bad Request` ("Code must be a 4- or 5-digit number.")

#### Scenario: Duplicate code on create
- **WHEN** `POST /courses` is called with a `code` that already exists on another course
- **THEN** the response is `400 Bad Request` ("Course code already exists")

#### Scenario: Duplicate code on update
- **WHEN** `PUT /courses/{course_id}` changes `code` to a value used by a different course
- **THEN** the response is `400 Bad Request` ("Course code is already used by another course")

### Requirement: Course Requires Subject, Teacher, and At Least One Schedule Block
The system SHALL require a non-blank `subject` (1-100 chars), a non-blank `teacher_name` (1-100 chars, matched or created via `get_or_create_teacher` by exact/normalized name), and 1-10 `CourseScheduleCreate` entries per course.

#### Scenario: No schedules provided
- **WHEN** `POST /courses` is called with an empty `schedules` array
- **THEN** the response is `400 Bad Request` ("At least one schedule block must be provided.")

#### Scenario: Blank teacher name
- **WHEN** `teacher_name` is an empty or whitespace-only string
- **THEN** the response is `400 Bad Request` ("A teacher name must be provided.")

### Requirement: Schedule Day Must Be a Spanish, Accent-Free Enum Value
The system SHALL only accept `day` values from `{"Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"}` for each schedule block (create, update, and bulk import). Spanish day names are no longer accepted.

#### Scenario: Invalid or accented day value
- **WHEN** a schedule's `day` is `"Miercoles"` (Spanish) or any value outside the allowed English set
- **THEN** the response is `400 Bad Request` listing the valid day values

### Requirement: Schedule Time Window Must Fall Within 07:00-19:00 with End After Start
The system SHALL require each schedule's `start_time` and `end_time` to be parseable as `HH:MM`, `start_time` to be within `07:00`-`18:00` inclusive, `end_time` to be within `08:00`-`19:00` inclusive, and `end_time` strictly greater than `start_time`.

#### Scenario: Malformed time string
- **WHEN** `start_time` or `end_time` cannot be parsed as `HH:MM`
- **THEN** the response is `400 Bad Request` describing the invalid format

#### Scenario: Start time outside allowed range
- **WHEN** `start_time` is before `07:00` or after `18:00`
- **THEN** the response is `400 Bad Request` ("... outside the allowed range (07:00 - 18:00)")

#### Scenario: End time not after start time
- **WHEN** `end_time` is less than or equal to `start_time`
- **THEN** the response is `400 Bad Request` ("End time ... must be greater than start time ...")

### Requirement: Schedule Blocks for the Same Course Must Not Overlap on the Same Day
The system SHALL reject a course whose own schedule blocks overlap in time on the same day, using interval semantics `[start, end)`.

#### Scenario: Two blocks on the same day overlap
- **WHEN** a course's schedules include two entries on "Monday" whose time ranges intersect
- **THEN** the response is `400 Bad Request` ("Overlap between the course's own schedule blocks.")

### Requirement: A Teacher Cannot Have Overlapping Schedules Across Different Courses
The system SHALL reject a new or updated schedule block that overlaps, on the same day, with any existing schedule block already assigned to the same teacher on a different course (semantics: `max(start) < min(end)` counts as overlap).

#### Scenario: New course overlaps an existing course by the same teacher
- **WHEN** creating or updating a course whose teacher already teaches an overlapping time slot on the same day in another course
- **THEN** the response is `400 Bad Request` ("Overlap with the teacher's existing schedule.")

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

### Requirement: Bulk Import Row Errors Do Not Expose Internals
In `POST /courses/bulk`, a row that fails a validation rule SHALL report that rule's message as its `detail`. A row that fails with any unexpected error SHALL report the generic detail "Unexpected error while importing this row.", and the exception SHALL be logged server-side and never included in the response.

#### Scenario: Unexpected database error on a row
- **WHEN** inserting a row raises an unexpected exception (for example a driver or integrity error not covered by validation)
- **THEN** that row appears in `errors` with detail "Unexpected error while importing this row.", the exception text does not appear anywhere in the response, and the other rows are still processed

#### Scenario: Validation error keeps its message
- **WHEN** a row has a duplicate course code
- **THEN** that row's `detail` is the duplicate-code validation message
