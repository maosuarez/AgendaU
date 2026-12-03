# Spec Delta

## ADDED Requirements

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

## REMOVED Requirements

### Requirement: First Registered User Becomes Creator
**Reason**: On a fresh deployment, whoever reached `/auth/signup` first, possibly an attacker, became the admin, and two concurrent signups could both become creators.
**Migration**: Create the first creator with `python -m app.cli create-admin --email <email>` (servers). Locally, use the seeded `admin` account (`ENV=local`, login enabled) or no-auth mode. Existing profiles and roles are unchanged.
