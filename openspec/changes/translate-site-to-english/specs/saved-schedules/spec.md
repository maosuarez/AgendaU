## MODIFIED Requirements

### Requirement: Delete Own Saved Schedule
The system SHALL expose `DELETE /saved-schedules/{schedule_id}`, deleting the row only if it exists AND belongs to the authenticated user; otherwise responds `404 Not Found`.

#### Scenario: Owner deletes their saved schedule
- **WHEN** the authenticated user owns `schedule_id`
- **THEN** the row is deleted and `204 No Content` is returned

#### Scenario: Non-owner attempts deletion
- **WHEN** `schedule_id` belongs to a different user (or does not exist)
- **THEN** the response is `404 Not Found` ("Schedule not found") — ownership is not distinguished from non-existence
