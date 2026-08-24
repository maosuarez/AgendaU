# Shared Schedules Specification

## Purpose
Lets an authenticated user send a generated schedule directly to another registered user by email (an in-app inbox model, not a public link), and lets the recipient view and remove what was shared with them.

## Requirements

### Requirement: All Shared-Schedule Operations Require Authentication
The system SHALL require `get_current_user` for every `/shared-schedules` endpoint. There is no unauthenticated/public viewing mode — sharing always targets a specific existing registered user's account, not a shareable link or token.

#### Scenario: Unauthenticated access
- **WHEN** a request to any `/shared-schedules` endpoint lacks a valid Bearer token
- **THEN** the response is `401 Unauthorized`

### Requirement: Share a Schedule to a Recipient Identified by Email
The system SHALL expose `POST /shared-schedules`, accepting `recipient_email`, `schedule_data` (JSON object), and optional `message`. The recipient SHALL be looked up by exact email match among existing profiles; a `SharedSchedule` row is created with `sender_id` = current user, `recipient_id` = recipient. Response is `201 Created` with sender_name, sender_email, schedule_data, message, created_at.

#### Scenario: Recipient email not registered
- **WHEN** `recipient_email` does not match any profile
- **THEN** the response is `404 Not Found` ("No se encontró ningún usuario con ese correo electrónico")

#### Scenario: Sharing with oneself
- **WHEN** `recipient_email` resolves to the authenticated user's own profile
- **THEN** the response is `400 Bad Request` ("No puedes compartir un horario contigo mismo")

#### Scenario: Valid share
- **WHEN** `recipient_email` matches a different, existing profile
- **THEN** a `SharedSchedule` row is created and `201 Created` is returned with the sender's name/email attached

### Requirement: Recipient Can List Schedules Shared With Them
The system SHALL expose `GET /shared-schedules/received`, returning all `SharedSchedule` rows where `recipient_id` equals the authenticated user's id, ordered by `created_at` descending, each including the sender's name and email.

#### Scenario: User has received shares
- **WHEN** an authenticated user with 2 received shares calls `GET /shared-schedules/received`
- **THEN** both are returned, most recent first, with sender identity attached; shares the user sent to others are not included

### Requirement: Recipient Can Delete a Received Share
The system SHALL expose `DELETE /shared-schedules/{schedule_id}`, deleting the row only if it exists AND its `recipient_id` equals the authenticated user's id (the sender cannot delete a share they sent via this route); otherwise `404 Not Found`.

#### Scenario: Recipient deletes a received share
- **WHEN** the authenticated user is the recipient of `schedule_id`
- **THEN** the row is deleted and `204 No Content` is returned

#### Scenario: Sender or unrelated user attempts deletion
- **WHEN** the authenticated user is the sender (not recipient) of `schedule_id`, or `schedule_id` does not exist
- **THEN** the response is `404 Not Found` ("Horario no encontrado")
