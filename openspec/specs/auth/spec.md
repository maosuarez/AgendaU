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
- **THEN** the request fails with `400 Bad Request` ("El email ya está registrado")

#### Scenario: Weak password
- **WHEN** the password lacks an uppercase letter or a digit, or is shorter than 6 characters
- **THEN** the request fails validation before reaching the database (422)

### Requirement: First Registered User Becomes Creator
The system SHALL assign the `creator` role automatically to the very first profile ever created (when the profiles table is empty at signup time); every subsequent signup SHALL receive `viewer`. No signup request can request a role directly.

#### Scenario: Bootstrap admin
- **WHEN** the profiles table is empty and a user signs up
- **THEN** the new profile is created with role `creator`

#### Scenario: Later signups default to viewer
- **WHEN** at least one profile already exists and a new user signs up
- **THEN** the new profile is created with role `viewer`, regardless of any `role` value sent in the request body

### Requirement: Login Issues a JWT Bearer Token
The system SHALL accept `POST /auth/login` as an OAuth2 password form (`username`=email, `password`), verify the bcrypt-hashed password, and return a JWT access token (`{"access_token", "token_type": "bearer"}`) with a `sub` (email) and `user_id` claim, expiring after `ACCESS_TOKEN_EXPIRE_MINUTES` (default 30).

#### Scenario: Successful login
- **WHEN** the email exists and the password matches its stored hash
- **THEN** the response is `200 OK` with a valid bearer JWT

#### Scenario: Invalid credentials
- **WHEN** the email does not exist or the password does not match
- **THEN** the response is `401 Unauthorized` ("Credenciales inválidas") with a `WWW-Authenticate: Bearer` header

### Requirement: Authenticated Requests Are Verified via JWT
The system SHALL protect routes with the `get_current_user` dependency, which decodes the Bearer token, requires both `sub` (email) and `user_id` claims to be present and valid, and loads the corresponding `Profile` from the database.

#### Scenario: Missing or invalid token
- **WHEN** a request to a protected endpoint carries no token, an expired token, or a token that fails signature/claim validation
- **THEN** the response is `401 Unauthorized` ("No se pudieron validar las credenciales")

#### Scenario: Token references a deleted user
- **WHEN** a token is otherwise valid but its `user_id` no longer matches any profile
- **THEN** the response is `401 Unauthorized`

### Requirement: Creator-Only Routes Are Gated by Role
The system SHALL further restrict certain routes with `get_current_creator`, which requires `get_current_user` to succeed AND the resolved profile's `role` to equal `creator`.

#### Scenario: Viewer calls a creator-only route
- **WHEN** an authenticated user with role `viewer` calls a creator-only endpoint
- **THEN** the response is `403 Forbidden` ("No tienes permisos suficientes")

### Requirement: Authenticated User Can View and Update Own Profile
The system SHALL expose `GET /auth/profile` (returns id, name, email, bio, role, created_at, updated_at) and `PUT /auth/profile` (updates any subset of name/email/bio) to the authenticated user only, both requiring `get_current_user`.

#### Scenario: Update own email to one already in use
- **WHEN** the authenticated user tries to change their email to one belonging to a different profile
- **THEN** the response is `400 Bad Request` ("El email ya está en uso por otro usuario")

#### Scenario: Partial update
- **WHEN** only `bio` is included in the `PUT /auth/profile` body
- **THEN** only `bio` changes; `name` and `email` remain unchanged

### Requirement: Authenticated User Can Change Own Password
The system SHALL expose `PUT /auth/profile/password`, requiring the correct `old_password` and a `new_password` meeting the same strength rule as signup (6-128 chars, ≥1 uppercase, ≥1 digit).

#### Scenario: Wrong current password
- **WHEN** `old_password` does not match the stored hash
- **THEN** the response is `400 Bad Request` ("La contraseña actual es incorrecta")

#### Scenario: Successful change
- **WHEN** `old_password` matches and `new_password` satisfies the strength rule
- **THEN** the password hash is updated and `200 OK` is returned

### Requirement: Authenticated User Can Delete Own Profile, Except the Primary Admin
The system SHALL expose `DELETE /auth/profile` (`204 No Content`) which deletes the authenticated user's own profile, cascading to their comments and saved schedules, and first removing any `shared_schedules` rows where they are sender or recipient (no DB-level cascade on that FK). The profile with the lowest `id` in the system ("primary admin") SHALL NOT be allowed to delete itself via this route.

#### Scenario: Primary admin attempts self-deletion
- **WHEN** the authenticated user is the profile with the lowest id in the system
- **THEN** the response is `403 Forbidden` ("El administrador principal no puede eliminar su cuenta")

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
- **THEN** the response is `400 Bad Request` ("No puedes cambiar tu propio rol")

#### Scenario: Target is the primary admin
- **WHEN** the target user of a role-assignment or deletion request is the profile with the lowest id
- **THEN** the response is `403 Forbidden`

#### Scenario: Creator deletes another user
- **WHEN** an authenticated creator calls `DELETE /auth/users/{user_id}` for a different, non-primary-admin user that exists
- **THEN** the target's shared_schedules rows are cleaned up, their comments/saved schedules cascade-delete, the profile is deleted, and `204 No Content` is returned

#### Scenario: Target user not found
- **WHEN** `user_id` does not match any profile
- **THEN** the response is `404 Not Found` ("Usuario no encontrado")
