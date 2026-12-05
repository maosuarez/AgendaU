# Spec Delta

## ADDED Requirements

### Requirement: Plan Items Have a Stable Key
Every item returned with a plan SHALL carry a key: its catalog code when it has one, otherwise its semester number, its name compared ignoring case, accents and extra spaces, and its occurrence among same-name items of that semester.

#### Scenario: Two elective slots in one semester
- **WHEN** semester 5 has two items named "Electiva"
- **THEN** their keys differ

#### Scenario: Matched subject
- **WHEN** an item is matched to catalog code "MATE1203"
- **THEN** its key is "MATE1203" in every plan version that contains it
