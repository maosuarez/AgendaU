# Spec Delta

## MODIFIED Requirements

### Requirement: Share a Schedule to a Recipient Identified by Email
The system SHALL expose `POST /shared-schedules`, accepting `recipient_email`, `schedule_data` (JSON object, at most 64 KiB when serialized as compact JSON), and optional `message`. The recipient SHALL be looked up by exact email match among existing profiles; a `SharedSchedule` row is created with `sender_id` = current user, `recipient_id` = recipient. Response is `201 Created` with sender_name, sender_email, schedule_data, message, created_at.

#### Scenario: Recipient email not registered
- **WHEN** `recipient_email` does not match any profile
- **THEN** the response is `404 Not Found` ("No user was found with that email address")

#### Scenario: Sharing with oneself
- **WHEN** `recipient_email` resolves to the authenticated user's own profile
- **THEN** the response is `400 Bad Request` ("You cannot share a schedule with yourself")

#### Scenario: Valid share
- **WHEN** `recipient_email` matches a different, existing profile
- **THEN** a `SharedSchedule` row is created and `201 Created` is returned with the sender's name/email attached

#### Scenario: Oversized schedule data
- **WHEN** `schedule_data` is larger than 64 KiB once serialized
- **THEN** the request fails validation (422) and no share is created
