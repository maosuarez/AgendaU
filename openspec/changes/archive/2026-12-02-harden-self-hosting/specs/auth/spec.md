## ADDED Requirements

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
