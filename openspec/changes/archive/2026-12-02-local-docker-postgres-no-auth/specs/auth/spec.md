## ADDED Requirements

### Requirement: Local No-Auth Mode Resolves Every Request to a Local Creator
When the `AUTH_DISABLED` environment variable is `true`, the system SHALL resolve every request to protected or creator-only routes to a single local profile with role `creator`, with or without a Bearer token. If that profile does not exist, the system SHALL create it on first use with the fixed email `local@agendau.local`, the name `Local User`, role `creator`, and a random unusable password hash. When `AUTH_DISABLED` is unset or any value other than `true`, authentication SHALL behave exactly as described by the other requirements in this spec.

#### Scenario: Protected request without a token in no-auth mode
- **WHEN** `AUTH_DISABLED=true` and a client calls a protected endpoint without an `Authorization` header
- **THEN** the request succeeds as the local creator profile instead of returning `401 Unauthorized`

#### Scenario: Creator-only request in no-auth mode
- **WHEN** `AUTH_DISABLED=true` and a client calls a creator-only endpoint (for example, creating a course)
- **THEN** the request is authorized as the local creator profile

#### Scenario: Local profile is provisioned once
- **WHEN** `AUTH_DISABLED=true`, no profile with email `local@agendau.local` exists, and two protected requests arrive one after the other
- **THEN** the first request creates the local profile and the second request reuses it, so exactly one local profile exists

#### Scenario: Normal mode is unaffected
- **WHEN** `AUTH_DISABLED` is unset and a client calls a protected endpoint without a token
- **THEN** the response is `401 Unauthorized` ("Could not validate credentials")

### Requirement: No-Auth Mode Is Refused Outside a Local Environment
The system SHALL refuse to start, raising an error at application startup, when `AUTH_DISABLED=true` is set and either `ENV` is not `local`, or `DATABASE_URL` contains a Supabase host (`supabase.co` or `supabase.com`).

#### Scenario: No-auth mode in production
- **WHEN** the backend starts with `AUTH_DISABLED=true` and `ENV=production`
- **THEN** startup fails with an error explaining that `AUTH_DISABLED` is only allowed when `ENV=local`

#### Scenario: No-auth mode against Supabase
- **WHEN** the backend starts with `AUTH_DISABLED=true`, `ENV=local`, and a `DATABASE_URL` whose host ends in `pooler.supabase.com`
- **THEN** startup fails with an error explaining that `AUTH_DISABLED` cannot be used with a Supabase database

#### Scenario: No-auth mode in local Docker
- **WHEN** the backend starts with `AUTH_DISABLED=true`, `ENV=local`, and a `DATABASE_URL` pointing at the local Compose Postgres service
- **THEN** startup succeeds

### Requirement: Auth Mode Is Discoverable by Clients
The system SHALL expose a public `GET /auth/mode` endpoint that requires no authentication and returns `200 OK` with `{"auth_disabled": <bool>}` reflecting the current mode.

#### Scenario: Frontend checks the mode
- **WHEN** a client calls `GET /auth/mode` without a token
- **THEN** the response is `200 OK` with `auth_disabled` set to `true` if and only if `AUTH_DISABLED=true`

### Requirement: Credential-Bound Account Actions Are Refused in No-Auth Mode
When `AUTH_DISABLED=true`, the system SHALL reject `PUT /auth/profile/password` and `DELETE /auth/profile` with `400 Bad Request` ("Not available when authentication is disabled"), because the local profile has no user-owned credentials.

#### Scenario: Password change in no-auth mode
- **WHEN** `AUTH_DISABLED=true` and a client calls `PUT /auth/profile/password`
- **THEN** the response is `400 Bad Request` and the profile is unchanged

#### Scenario: Account deletion in no-auth mode
- **WHEN** `AUTH_DISABLED=true` and a client calls `DELETE /auth/profile`
- **THEN** the response is `400 Bad Request` and the local profile still exists
