## MODIFIED Requirements

### Requirement: Share a Schedule to a Recipient Identified by Email
The system SHALL expose `POST /shared-schedules`, accepting `recipient_email`, `schedule_data` (JSON object), and optional `message`. The recipient SHALL be looked up by exact email match among existing profiles; a `SharedSchedule` row is created with `sender_id` = current user, `recipient_id` = recipient. Response is `201 Created` with sender_name, sender_email, schedule_data, message, created_at.

#### Scenario: Recipient email not registered
- **WHEN** `recipient_email` does not match any profile
- **THEN** the response is `404 Not Found` ("No user was found with that email address")

#### Scenario: Sharing with oneself
- **WHEN** `recipient_email` resolves to the authenticated user's own profile
- **THEN** the response is `400 Bad Request` ("You cannot share a schedule with yourself")

#### Scenario: Valid share
- **WHEN** `recipient_email` matches a different, existing profile
- **THEN** a `SharedSchedule` row is created and `201 Created` is returned with the sender's name/email attached

### Requirement: Recipient Can Delete a Received Share
The system SHALL expose `DELETE /shared-schedules/{schedule_id}`, deleting the row only if it exists AND its `recipient_id` equals the authenticated user's id (the sender cannot delete a share they sent via this route); otherwise `404 Not Found`.

#### Scenario: Recipient deletes a received share
- **WHEN** the authenticated user is the recipient of `schedule_id`
- **THEN** the row is deleted and `204 No Content` is returned

#### Scenario: Sender or unrelated user attempts deletion
- **WHEN** the authenticated user is the sender (not recipient) of `schedule_id`, or `schedule_id` does not exist
- **THEN** the response is `404 Not Found` ("Schedule not found")
