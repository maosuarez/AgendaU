# Spec Delta

## MODIFIED Requirements

### Requirement: Student Context Is Not Stored on the Server
Program list choice, missing credits and interests SHALL persist only on the device and SHALL NOT be stored or logged by the server. The study plan and passed plan items a user saves to their profile SHALL be stored with the profile (see `profile-curriculum`); passed subjects marked only in the elective explorer SHALL stay on the device. Grades SHALL never be requested.

#### Scenario: Recommendation request
- **WHEN** a student asks for recommendations
- **THEN** the server uses the data for the response and keeps none of it

#### Scenario: Passed in the profile's plan
- **WHEN** a signed-in student has a subject passed in their profile's study plan
- **THEN** the elective explorer treats it as passed without it being marked on the device
