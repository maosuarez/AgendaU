# Spec Delta

## ADDED Requirements

### Requirement: Passed Subjects Outside the Plan
A user with a chosen plan SHALL be able to record catalog subjects they passed that are not items of the plan (at most 60), and optionally assign each to one elective or emphasis slot of the plan. Codes SHALL be resolved to the canonical catalog subject; unknown codes, plan items and duplicates SHALL be dropped. A slot SHALL hold at most one subject, a slot key that is not an elective or emphasis item of the plan SHALL be cleared, and an assigned slot SHALL count as passed.

#### Scenario: Elective slot filled
- **WHEN** a user assigns catalog subject "ART101" to the elective slot "s5:electiva#1" and saves
- **THEN** `GET /me/curriculum` returns ART101 with that slot and the slot key among the passed keys

#### Scenario: Subject from another plan
- **WHEN** a user adds a passed subject that no item of their plan contains, without a slot
- **THEN** it is stored and counts as passed in elective recommendations and Explore

#### Scenario: Unknown code
- **WHEN** a saved extra subject has a code absent from the catalog
- **THEN** it is not stored

#### Scenario: Slot used twice
- **WHEN** two extra subjects name the same slot
- **THEN** only the first keeps it

#### Scenario: Choose the subject of a slot in the Profile
- **WHEN** the user picks a catalog subject for an elective slot in the Study Plan section and saves
- **THEN** the slot shows that subject and counts as passed
