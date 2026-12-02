# error-messages Specification

## Purpose
Defines how failures are reported to users: messages must say what went wrong so the user can act, while never exposing internals (stack traces, driver errors) or letting the login form reveal which emails are registered.

## Requirements

### Requirement: Errors Say What Failed Without Exposing Internals
The frontend SHALL show, for every failed API call, a message that names what went wrong, chosen by cause: no connection → a connection message; `401` → session expired (the login form instead shows "Incorrect email or password."); `403` → the backend reason or a no-permission message; `429` → a try-again-later message; other `4xx` → the backend `detail` string, with `422` validation lists shown as `field: message`; `5xx` → a generic server-problem message. When no specific reason is available, the message SHALL name the failed action (e.g. "Couldn't save the course."). The frontend SHALL NOT display the `detail` of a `5xx` response.

#### Scenario: Server down during login
- **WHEN** the login request cannot reach the server
- **THEN** the user sees a connection message, not "Incorrect email or password."

#### Scenario: Business-rule error
- **WHEN** a creator saves a course whose code already exists and the backend answers `400` with a detail
- **THEN** that detail is shown to the user

#### Scenario: Internal error
- **WHEN** any request answers `500`
- **THEN** the user sees the generic server message, whatever the response body contains

### Requirement: Backend Error Bodies Contain No Internals
The backend SHALL NOT return exception text, stack traces, SQL or driver messages in any response. Unexpected errors SHALL be logged server-side and answered with a generic message.

#### Scenario: Database unreachable on the health check
- **WHEN** `GET /health-db` cannot reach the database
- **THEN** the response is `{"status": "error", "database": "unreachable"}` with no exception text

### Requirement: Registration and Sharing May Reveal Registered Emails
Signup SHALL keep answering a duplicate email with "Email is already registered", and schedule sharing SHALL keep answering an unknown recipient with "No user was found with that email address", because the specific reason lets the user correct the input. Login SHALL NOT reveal it (see the auth capability).

#### Scenario: Duplicate signup email
- **WHEN** a user signs up with an email that already has an account
- **THEN** the signup form shows that the email already has an account and returns to the email step
