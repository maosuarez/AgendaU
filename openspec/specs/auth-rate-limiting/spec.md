# auth-rate-limiting Specification

## Purpose

Limits how often clients can attempt to log in or sign up, so passwords cannot be brute-forced online and accounts cannot be mass-created, while keeping limits shared across every backend instance.

## Requirements

### Requirement: Failed Logins Are Limited per Account
The system SHALL count failed `POST /auth/login` attempts per submitted username, compared case-insensitively after trimming. When 5 failures for that username occurred in the last 15 minutes, further login attempts for it SHALL be refused with `429` before any password check, until the oldest counted failure leaves the window. Successful logins SHALL NOT be counted.

#### Scenario: Fifth failure then a blocked attempt
- **WHEN** a client fails to log in as `user@example.com` 5 times within 15 minutes and then tries again with the correct password
- **THEN** the sixth attempt returns `429 Too Many Requests` and no token is issued

#### Scenario: Window expires
- **WHEN** 15 minutes have passed since the oldest of those 5 failures
- **THEN** a login with the correct password succeeds with `200 OK`

#### Scenario: Different account is unaffected
- **WHEN** `user@example.com` is blocked and the same client logs in as `other@example.com` with valid credentials
- **THEN** the login succeeds, unless the client IP limit is also reached

### Requirement: Failed Logins Are Limited per Client IP
The system SHALL count failed `POST /auth/login` attempts per client IP. When 20 failures from that IP occurred in the last 15 minutes, further login attempts from it SHALL be refused with `429` before any password check, whatever username is submitted.

#### Scenario: Credential stuffing from one IP
- **WHEN** one IP fails 20 logins across different usernames within 15 minutes and then tries another username
- **THEN** the attempt returns `429 Too Many Requests`

### Requirement: Signups Are Limited per Client IP
The system SHALL count `POST /auth/signup` attempts per client IP, successful or not. When 5 attempts from that IP occurred in the last 60 minutes, further signups from it SHALL be refused with `429` before any validation against the database.

#### Scenario: Mass account creation
- **WHEN** one IP submits 5 signups within an hour and then submits a sixth with a new valid email
- **THEN** the sixth returns `429 Too Many Requests` and no profile is created

### Requirement: Rate-Limited Responses Use a Fixed Contract
A refused attempt SHALL return `429 Too Many Requests` with body `{"detail": "Too many attempts. Try again later."}` and a `Retry-After` header holding the whole number of seconds (at least 1) until an attempt would be accepted again. The response SHALL NOT reveal whether the submitted username exists.

#### Scenario: Retry-After present
- **WHEN** a login is refused by a limit
- **THEN** the response has status `429`, the fixed detail message, and a positive integer `Retry-After` header

#### Scenario: Unknown and known accounts look the same
- **WHEN** an unregistered username and a registered username each reach the per-account limit
- **THEN** both receive identical `429` responses

### Requirement: Limits Hold Across Backend Instances
Attempt counts SHALL be stored so that every backend instance and worker sharing the database sees the same counts. Records older than the longest window SHALL be eligible for deletion and SHALL NOT affect any decision.

#### Scenario: Two workers
- **WHEN** 3 failed logins for one username reach worker A and 2 more reach worker B within 15 minutes
- **THEN** the next login for that username returns `429` on either worker

### Requirement: Client IP Is Resolved from the Trusted Proxy Hop
The system SHALL take the client IP from the last entry of `X-Forwarded-For` when that header is present, and otherwise from the TCP peer address. This assumes the backend is reachable only through the frontend proxy or the hosting platform, which append the address they observed.

#### Scenario: Spoofed leading entry
- **WHEN** a request arrives with `X-Forwarded-For: 1.2.3.4, 203.0.113.9`
- **THEN** the attempt is counted against `203.0.113.9`

#### Scenario: Direct connection
- **WHEN** a request has no `X-Forwarded-For` header
- **THEN** the attempt is counted against the TCP peer address

### Requirement: No Limits in No-Auth Mode
When `AUTH_DISABLED=true`, the system SHALL NOT apply or record login and signup attempt limits.

#### Scenario: Local no-auth mode
- **WHEN** `AUTH_DISABLED=true` and a client calls `POST /auth/login` repeatedly
- **THEN** no request is refused with `429` and no attempt is recorded
