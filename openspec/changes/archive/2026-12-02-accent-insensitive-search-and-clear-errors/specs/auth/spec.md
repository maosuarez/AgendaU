## MODIFIED Requirements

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
