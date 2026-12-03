# Auth Specification

## Purpose
Handles account signup, login, JWT-based session verification, profile self-management, and the two-role authorization model (`creator` vs `viewer`) that gates write access across the rest of the system.

## Requirements

### Requirement: Signup Creates a Profile with Enforced Password and Name Rules
The system SHALL accept `POST /auth/signup` with `name` (1-100 chars, no single whitespace-separated word ≥20 chars), `email` (valid, unique), `password` (6-128 chars, must contain at least one uppercase letter and one digit), and optional `bio` (≤255 chars). The `role` field, if sent, is ignored (`extra: "ignore"`). The response is `201 Created` with the created profile (id, name, email, bio, role).

#### Scenario: Valid signup
- **WHEN** a client POSTs a name, unique email, and a password containing an uppercase letter and a digit
- **THEN** the profile is created and returned with `201 Created`

#### Scenario: Duplicate email
- **WHEN** the submitted email already belongs to an existing profile
- **THEN** the request fails with `400 Bad Request` ("Email is already registered")

#### Scenario: Weak password
- **WHEN** the password lacks an uppercase letter or a digit, or is shorter than 6 characters
- **THEN** the request fails validation before reaching the database (422)

### Requirement: Login Issues a JWT Bearer Token
The system SHALL accept `POST /auth/login` as an OAuth2 password form (`username`=email, `password`), verify the bcrypt-hashed password, and return a JWT access token (`{"access_token", "token_type": "bearer"}`) with a `sub` (email) and `user_id` claim, expiring after `ACCESS_TOKEN_EXPIRE_MINUTES` (default 30). A failed login SHALL NOT reveal whether the email is registered: an unknown email and a wrong password SHALL return the same status and message, and an unknown email SHALL still perform a bcrypt verification so response timing is comparable.

#### Scenario: Successful login
- **WHEN** the email exists and the password matches its stored hash
- **THEN** the response is `200 OK` with a valid bearer JWT

#### Scenario: Invalid credentials
- **WHEN** the email does not exist or the password does not match
- **THEN** the response is `401 Unauthorized` ("Invalid credentials") with a `WWW-Authenticate: Bearer` header

#### Scenario: Unknown email costs a password check
- **WHEN** a client logs in with an email that has no profile
- **THEN** the system runs a bcrypt verification against a throwaway hash before returning `401 Unauthorized` ("Invalid credentials")

### Requirement: Authenticated Requests Are Verified via JWT
The system SHALL protect routes with the `get_current_user` dependency, which decodes the Bearer token, requires both `sub` (email) and `user_id` claims to be present and valid, and loads the corresponding `Profile` from the database.

#### Scenario: Missing or invalid token
- **WHEN** a request to a protected endpoint carries no token, an expired token, or a token that fails signature/claim validation
- **THEN** the response is `401 Unauthorized` ("Could not validate credentials")

#### Scenario: Token references a deleted user
- **WHEN** a token is otherwise valid but its `user_id` no longer matches any profile
- **THEN** the response is `401 Unauthorized`

### Requirement: Creator-Only Routes Are Gated by Role
The system SHALL further restrict certain routes with `get_current_creator`, which requires `get_current_user` to succeed AND the resolved profile's `role` to equal `creator`.

#### Scenario: Viewer calls a creator-only route
- **WHEN** an authenticated user with role `viewer` calls a creator-only endpoint
- **THEN** the response is `403 Forbidden` ("You do not have sufficient permissions")

### Requirement: Authenticated User Can View and Update Own Profile
The system SHALL expose `GET /auth/profile` (returns id, name, email, bio, role, created_at, updated_at) and `PUT /auth/profile` (updates any subset of name/email/bio) to the authenticated user only, both requiring `get_current_user`.

#### Scenario: Update own email to one already in use
- **WHEN** the authenticated user tries to change their email to one belonging to a different profile
- **THEN** the response is `400 Bad Request` ("Email is already in use by another user")

#### Scenario: Partial update
- **WHEN** only `bio` is included in the `PUT /auth/profile` body
- **THEN** only `bio` changes; `name` and `email` remain unchanged

### Requirement: Authenticated User Can Change Own Password
The system SHALL expose `PUT /auth/profile/password`, requiring the correct `old_password` and a `new_password` meeting the same strength rule as signup (6-128 chars, ≥1 uppercase, ≥1 digit).

#### Scenario: Wrong current password
- **WHEN** `old_password` does not match the stored hash
- **THEN** the response is `400 Bad Request` ("Current password is incorrect")

#### Scenario: Successful change
- **WHEN** `old_password` matches and `new_password` satisfies the strength rule
- **THEN** the password hash is updated and `200 OK` is returned

### Requirement: Authenticated User Can Delete Own Profile, Except the Primary Admin
The system SHALL expose `DELETE /auth/profile` (`204 No Content`) which deletes the authenticated user's own profile, cascading to their comments and saved schedules, and first removing any `shared_schedules` rows where they are sender or recipient (no DB-level cascade on that FK). The profile with the lowest `id` in the system ("primary admin") SHALL NOT be allowed to delete itself via this route.

#### Scenario: Primary admin attempts self-deletion
- **WHEN** the authenticated user is the profile with the lowest id in the system
- **THEN** the response is `403 Forbidden` ("The primary admin cannot delete their own account")

#### Scenario: Regular user deletes own profile
- **WHEN** a non-primary-admin authenticated user calls `DELETE /auth/profile`
- **THEN** their shared_schedules rows (as sender or recipient) are removed, their comments and saved schedules cascade-delete, the profile is deleted, and `204 No Content` is returned

### Requirement: Creator Can Manage Other Users
The system SHALL expose, to `creator` role only: `GET /auth/users` (list all profiles), `PATCH /auth/users/{user_id}/role` (set another user's role to `creator` or `viewer`), and `DELETE /auth/users/{user_id}` (delete another user, cascading comments and saved schedules, and pre-cleaning their shared_schedules rows). A creator cannot target themselves through the role-assignment or user-deletion routes, and no one can change the primary admin's role or delete the primary admin.

#### Scenario: Creator changes another user's role
- **WHEN** an authenticated creator PATCHes `/auth/users/{id}/role` with `{"role": "creator"}` or `{"role": "viewer"}` for a different user who is not the primary admin
- **THEN** the target's role is updated and returned with `200 OK`

#### Scenario: Creator attempts to change own role
- **WHEN** `user_id` in the path equals the current creator's own id
- **THEN** the response is `400 Bad Request` ("You cannot change your own role")

#### Scenario: Target is the primary admin
- **WHEN** the target user of a role-assignment or deletion request is the profile with the lowest id
- **THEN** the response is `403 Forbidden`

#### Scenario: Creator deletes another user
- **WHEN** an authenticated creator calls `DELETE /auth/users/{user_id}` for a different, non-primary-admin user that exists
- **THEN** the target's shared_schedules rows are cleaned up, their comments/saved schedules cascade-delete, the profile is deleted, and `204 No Content` is returned

#### Scenario: Target user not found
- **WHEN** `user_id` does not match any profile
- **THEN** the response is `404 Not Found` ("User not found")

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

### Requirement: Startup Refuses a Missing or Public Signing Key
When authentication is enabled (`AUTH_DISABLED` is not `true`) and `ENV` is not `test`, the system SHALL refuse to start if `SECRET_KEY` is unset or blank. When, in addition, `ENV` is not `local`, the system SHALL refuse to start if `SECRET_KEY` is a known public placeholder (`local-dev-not-secret`, `change-me`, `changeme`, `secret`, `your-secret-key`, compared case-insensitively). A key shorter than 32 characters SHALL only produce a startup warning.

#### Scenario: Missing key with login enabled
- **WHEN** the backend starts with `AUTH_DISABLED=false`, `ENV=production` and no `SECRET_KEY`
- **THEN** startup fails with an error explaining that `SECRET_KEY` is required

#### Scenario: Compose placeholder on a server
- **WHEN** the backend starts with `AUTH_DISABLED=false`, `ENV=production` and `SECRET_KEY=local-dev-not-secret`
- **THEN** startup fails with an error explaining that the key is a public placeholder

#### Scenario: Compose placeholder locally
- **WHEN** the backend starts with `AUTH_DISABLED=false`, `ENV=local` and `SECRET_KEY=local-dev-not-secret`
- **THEN** startup succeeds

#### Scenario: No-auth mode
- **WHEN** the backend starts with `AUTH_DISABLED=true`, `ENV=local` and no `SECRET_KEY`
- **THEN** startup succeeds

### Requirement: Operator CLI Can Create an Admin and Reset Passwords
The backend SHALL provide a command-line tool, `python -m app.cli`, run with direct access to the database, with these commands:
- `create-admin --email <email> [--name <name>] [--promote]`: creates a profile with role `creator`. If the email already exists, it SHALL fail without changes, unless `--promote` is given, in which case it SHALL set that profile's role to `creator` and leave its password unchanged.
- `reset-password --email <email>`: sets a new password for an existing profile, and SHALL fail if the email does not exist.

The password SHALL be read from the `AGENDAU_PASSWORD` environment variable when set, otherwise from an interactive prompt with confirmation. It SHALL never be accepted as a command-line argument. It SHALL satisfy the signup password rules. On failure, the tool SHALL exit with a non-zero status and a one-line message.

#### Scenario: Bootstrap the first admin on a server
- **WHEN** an operator runs `create-admin --email owner@example.com` with a valid password on an empty production database
- **THEN** a creator profile `owner@example.com` exists and can log in with that password

#### Scenario: Weak password
- **WHEN** the password has no uppercase letter or no digit
- **THEN** the tool exits non-zero and no profile is created or changed

#### Scenario: Promote an existing account
- **WHEN** an operator runs `create-admin --email viewer@example.com --promote` for an existing viewer
- **THEN** that profile's role becomes `creator` and its password is unchanged

#### Scenario: Existing email without promote
- **WHEN** an operator runs `create-admin` for an email that already exists, without `--promote`
- **THEN** the tool exits non-zero and nothing changes

#### Scenario: Reset a forgotten password
- **WHEN** an operator runs `reset-password --email owner@example.com` with a valid new password
- **THEN** that profile can log in with the new password and not with the old one

### Requirement: Signup Always Creates a Viewer
The system SHALL assign the `viewer` role to every profile created through `POST /auth/signup`, including when the profiles table is empty. No signup request can request a role directly. Creators SHALL only come from the operator CLI, the default local admin seed, the no-auth local profile, or a creator changing another user's role.

#### Scenario: Signup on an empty database
- **WHEN** the profiles table is empty and a user signs up
- **THEN** the new profile is created with role `viewer`

#### Scenario: Role in the request body is ignored
- **WHEN** a user signs up sending `"role": "creator"`
- **THEN** the new profile is created with role `viewer`

### Requirement: Startup Requires an Explicit Environment
The system SHALL refuse to start, raising an error at application startup, when the `ENV` environment variable is unset, blank, or not one of `local`, `production` or `test` (compared case-insensitively after trimming). There SHALL be no implicit default for `ENV`.

#### Scenario: ENV unset
- **WHEN** the backend starts without `ENV`
- **THEN** startup fails with an error naming the accepted values

#### Scenario: Unknown value
- **WHEN** the backend starts with `ENV=prod`
- **THEN** startup fails with an error naming the accepted values

#### Scenario: Accepted value
- **WHEN** the backend starts with `ENV=production`, login enabled and a strong `SECRET_KEY`
- **THEN** startup succeeds
