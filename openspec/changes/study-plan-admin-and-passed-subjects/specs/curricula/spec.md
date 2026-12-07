# Spec Delta

## ADDED Requirements

### Requirement: Creators Edit Plans in the App
A creator SHALL be able to list, create, edit and delete study plans from an admin page: program code and name, version, effective date, declared total credits, and per semester its credit limit and items with every field of the plan file. The page SHALL show semester credits against their limit and the computed plan total against the declared one, accept a plan file to fill the form, and save through the import rules, showing the report or the error.

#### Scenario: Create a plan
- **WHEN** a creator fills a new plan with two semesters and saves
- **THEN** the plan is stored and the catalog-match report is shown

#### Scenario: Edit a plan
- **WHEN** a creator opens a stored plan, changes an item's credits and saves
- **THEN** the stored plan is replaced and students' passed marks on unchanged items remain

#### Scenario: Semester over its limit
- **WHEN** a semester's items add up to more than its credit limit
- **THEN** the page flags the semester and the save is rejected naming it

#### Scenario: Viewer opens the page
- **WHEN** a viewer navigates to the admin study plans page
- **THEN** they are redirected away
