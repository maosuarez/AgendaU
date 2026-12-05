# profile-curriculum Specification

## Purpose

Lets a signed-in student keep their study plan and the plan items they passed on their profile.

## Requirements

### Requirement: A Profile Holds One Study Plan
A signed-in user SHALL be able to choose one stored study plan by program code and version, replace it and clear it. The choice SHALL be stored with the profile and removed when the account is deleted.

#### Scenario: Choose a plan
- **WHEN** a user saves program "ISIS" version "2025-1"
- **THEN** `GET /me/curriculum` returns that plan for that user only

#### Scenario: Unknown plan
- **WHEN** a user saves a program and version that is not stored
- **THEN** the response is `404 Not Found` and nothing changes

#### Scenario: Account deleted
- **WHEN** the user deletes their account
- **THEN** their saved plan is removed

### Requirement: Passed Items Are Stored by Item Key
The user SHALL be able to mark plan items as passed. Only keys of items of the chosen plan SHALL be stored; others SHALL be dropped. Grades SHALL never be requested or stored.

#### Scenario: Key from another plan
- **WHEN** the saved keys include one that is not an item of the chosen plan
- **THEN** it is not stored

#### Scenario: Plan re-imported
- **WHEN** a creator re-imports the same program and version
- **THEN** the user's passed marks on unchanged items remain

### Requirement: Removed Plans Are Reported
When the chosen plan is no longer stored, reading it SHALL still return the choice marked as unavailable.

#### Scenario: Plan deleted by a creator
- **WHEN** the chosen plan is deleted
- **THEN** `GET /me/curriculum` returns it with `available: false`

### Requirement: The Profile Page Shows the Study Plan
The Profile page SHALL display the Study Plan section alongside Account Details, Password/Security, My Comments, and Account Deletion in a full-width, full-scroll layout without hiding sections behind a tab selector, allowing users to choose a plan, view it by semester with credits, credit limits, prerequisites and requirement text, mark items passed and see passed credits per semester and overall.

#### Scenario: Progress
- **WHEN** the user marks items worth 12 of the plan's 160 credits as passed and saves
- **THEN** the Study Plan section shows 12 / 160 credits and the semester totals, also after reloading on another device

#### Scenario: Full-page visibility
- **WHEN** the user visits `/profile`
- **THEN** Account Details, Study Plan, My Comments, and (when authentication is enabled) Password and Account Deletion sections are all visible on the scrollable page without switching tabs
