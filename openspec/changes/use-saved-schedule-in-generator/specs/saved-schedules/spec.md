# Spec Delta

## ADDED Requirements

### Requirement: Load Subjects from a Saved Schedule into the Generator
When viewing a saved or shared schedule, the system SHALL offer an action to load its unique subjects (deduplicated across components, without locking specific sections or professors) into the active term's schedule generator and navigate to the generator page.

#### Scenario: Generator has no courses yet
- **WHEN** the user opens a saved schedule and triggers the action while their generator has no courses
- **THEN** the schedule's unique subjects are loaded into the generator (preserving any existing free-time blocks) and the user is taken to `/dashboard`

#### Scenario: Generator already has courses and user chooses replace
- **WHEN** the user opens a saved schedule while the generator already has courses and chooses to replace them
- **THEN** the generator's courses are replaced with only the saved schedule's unique subjects (up to 12) and the user is taken to `/dashboard`

#### Scenario: Generator already has courses and user chooses add
- **WHEN** the user opens a saved schedule while the generator already has courses and chooses to add to existing
- **THEN** subjects from the saved schedule not already present in the generator are appended up to 12 total courses and the user is taken to `/dashboard`
