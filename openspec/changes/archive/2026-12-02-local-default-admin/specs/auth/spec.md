## ADDED Requirements

### Requirement: Default Local Admin Is Seeded When the Database Is Empty
When `ENV=local`, `AUTH_DISABLED` is not `true`, and the `profiles` table is empty at application startup, the system SHALL create a profile with email `admin@agendau.local`, name `Admin`, role `creator`, and password `admin`. In any other environment, or when any profile already exists, the system SHALL NOT create it. Concurrent startups (multiple workers) SHALL result in exactly one such profile.

#### Scenario: Fresh local database with auth enabled
- **WHEN** the backend starts with `ENV=local`, `AUTH_DISABLED=false`, and no profiles
- **THEN** a creator profile `admin@agendau.local` exists whose password is `admin`

#### Scenario: Hosted environment
- **WHEN** the backend starts with `ENV=production` and no profiles
- **THEN** no profile is created

#### Scenario: Existing profiles
- **WHEN** the backend starts with `ENV=local` and at least one profile already exists
- **THEN** no profile is created

### Requirement: Local Login Accepts the `admin` Alias
When `ENV=local`, `POST /auth/login` SHALL treat the username `admin` (case-insensitive, surrounding whitespace ignored) as `admin@agendau.local`. In other environments, the username SHALL be matched against emails only, as it is today.

#### Scenario: Alias login in local mode
- **WHEN** `ENV=local` and a client logs in with username `admin` and the correct password of `admin@agendau.local`
- **THEN** the response is `200 OK` with a bearer token for that profile

#### Scenario: Alias outside local mode
- **WHEN** `ENV=production` and a client logs in with username `admin`
- **THEN** the response is `401 Unauthorized` ("Invalid credentials") unless a profile with that exact email exists

### Requirement: Default-Credential Login Requires a Password Change
When the profile `admin@agendau.local` logs in successfully with the password `admin`, the system SHALL return `must_change_password: true` alongside the token, and the token SHALL carry a `pwd_change_required` claim. Every other successful login SHALL return `must_change_password: false` and a token without the claim. While a request's token carries the claim, the system SHALL answer every protected or creator-only route with `403 Forbidden` ("Password change required"), except `GET /auth/profile` (which includes `must_change_password: true` in its response) and `PUT /auth/profile/password`.

#### Scenario: First login with the default password
- **WHEN** a client logs in as `admin@agendau.local` with password `admin`
- **THEN** the response includes `must_change_password: true`, and a creator-only request made with that token returns `403` ("Password change required")

#### Scenario: Changing the password unlocks the account
- **WHEN** the client calls `PUT /auth/profile/password` with `old_password: "admin"` and a new password that meets the strength rule, then logs in again with the new password
- **THEN** the new login returns `must_change_password: false`, and creator-only requests succeed with the new token

#### Scenario: Default password cannot be restored
- **WHEN** the admin tries to change the password back to `admin`
- **THEN** the request fails the strength validation (422), so the forced change cannot be repeated by choice
