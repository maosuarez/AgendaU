# Spec Delta

## MODIFIED Requirements

### Requirement: Save a Generated Schedule
The system SHALL expose `POST /saved-schedules`, accepting `name` (string) and `schedule_data` (JSON object — the serialized `ScheduleResponse`, at most 64 KiB when serialized as compact JSON), and create a `SavedSchedule` row owned by the authenticated user. Response is `201 Created` with id, name, schedule_data, created_at.

#### Scenario: Save with valid data
- **WHEN** an authenticated user POSTs a `name` and `schedule_data` object
- **THEN** a new saved schedule is created under their profile and returned with `201 Created`

#### Scenario: Oversized schedule data
- **WHEN** an authenticated user POSTs a `schedule_data` object larger than 64 KiB once serialized
- **THEN** the request fails validation (422) and nothing is stored
