# Spec Delta

## MODIFIED Requirements

### Requirement: Generate Schedules Endpoint Accepts Preferences and a Result Count
The system SHALL expose `POST /generate-schedules?count=` (authenticated: requires `get_current_user`, like every other user route) accepting a `FilteredCourses` body: `preferencias` (dict of subject name → `SubjectPreference{profesores, codes}`) and optional `freetime` (dict of day name → list of hours that must remain free). `count` SHALL default to 10 and be constrained to the range 1-50.

#### Scenario: No preferences supplied
- **WHEN** `preferencias` is empty
- **THEN** the response is `400 Bad Request` ("No valid preferences were provided")

#### Scenario: Count out of range
- **WHEN** `count` is 0 or 51
- **THEN** the request fails validation (422)

#### Scenario: Unauthenticated request
- **WHEN** a request without a valid Bearer token calls `POST /generate-schedules` and `AUTH_DISABLED` is not `true`
- **THEN** the response is `401 Unauthorized` and no generation runs

#### Scenario: No-auth mode
- **WHEN** `AUTH_DISABLED=true` and a request without a token calls `POST /generate-schedules`
- **THEN** the request is served as the local creator

## ADDED Requirements

### Requirement: Generation Input Size Is Bounded
The system SHALL reject a `POST /generate-schedules` body with `422` when `preferencias` has more than 12 subjects, any subject name is longer than 100 characters, any subject lists more than 50 `profesores` or more than 50 `codes`, or `freetime` has more than 6 days or more than 12 hours on any day. The check SHALL happen before any database query.

#### Scenario: Too many subjects
- **WHEN** an authenticated client sends 13 subjects in `preferencias`
- **THEN** the response is `422` and no course lookup is made

#### Scenario: Oversized filter list
- **WHEN** one subject lists 51 codes
- **THEN** the response is `422`

#### Scenario: Within limits
- **WHEN** a client sends 12 subjects, each with up to 50 professors and 50 codes
- **THEN** the request is processed normally
