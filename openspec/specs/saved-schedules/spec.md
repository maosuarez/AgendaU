# Saved Schedules Specification

## Purpose
Lets an authenticated user persist a generated schedule (the output of schedule generation) to their own profile so it can be revisited later, and manage (list, delete) their saved schedules.

## Requirements

### Requirement: All Saved-Schedule Operations Require Authentication and Are Scoped to the Owner
The system SHALL require `get_current_user` for every `/saved-schedules` endpoint, and SHALL scope all reads, and deletes to rows where `profile_id` matches the authenticated user's id.

#### Scenario: Unauthenticated access
- **WHEN** a request to any `/saved-schedules` endpoint lacks a valid Bearer token
- **THEN** the response is `401 Unauthorized`

### Requirement: Save a Generated Schedule
The system SHALL expose `POST /saved-schedules`, accepting `name` (string) and `schedule_data` (JSON object — the serialized `ScheduleResponse`, at most 64 KiB when serialized as compact JSON), and create a `SavedSchedule` row owned by the authenticated user. Response is `201 Created` with id, name, schedule_data, created_at.

#### Scenario: Save with valid data
- **WHEN** an authenticated user POSTs a `name` and `schedule_data` object
- **THEN** a new saved schedule is created under their profile and returned with `201 Created`

#### Scenario: Oversized schedule data
- **WHEN** an authenticated user POSTs a `schedule_data` object larger than 64 KiB once serialized
- **THEN** the request fails validation (422) and nothing is stored

### Requirement: List Own Saved Schedules
The system SHALL expose `GET /saved-schedules`, returning all saved schedules belonging to the authenticated user, ordered by `created_at` descending.

#### Scenario: User has multiple saved schedules
- **WHEN** an authenticated user with 3 saved schedules calls `GET /saved-schedules`
- **THEN** all 3 are returned, most recently created first, and no other user's saved schedules are included

### Requirement: Delete Own Saved Schedule
The system SHALL expose `DELETE /saved-schedules/{schedule_id}`, deleting the row only if it exists AND belongs to the authenticated user; otherwise responds `404 Not Found`.

#### Scenario: Owner deletes their saved schedule
- **WHEN** the authenticated user owns `schedule_id`
- **THEN** the row is deleted and `204 No Content` is returned

#### Scenario: Non-owner attempts deletion
- **WHEN** `schedule_id` belongs to a different user (or does not exist)
- **THEN** the response is `404 Not Found` ("Schedule not found") — ownership is not distinguished from non-existence

### Requirement: Previously Saved Schedules Remain Viewable
The system SHALL display schedules saved or shared before the response format gained exact blocks, using the data they stored.

#### Scenario: Old saved schedule
- **WHEN** a user opens a schedule saved with only the 12x6 grid
- **THEN** it renders with the same courses and times as before
