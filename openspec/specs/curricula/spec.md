# curricula Specification

## Purpose

Keeps the study plans (pensums) of each academic program, one per plan version, so that the platform knows which subjects, credits, semester credit limits and prerequisites apply to a student's plan.

## Requirements

### Requirement: Study Plans Are Versioned per Program
The system SHALL store study plans identified by a program code and a plan version (e.g. `2025-1`). Several versions of the same program SHALL coexist, and importing a plan with an existing program code and version SHALL replace that plan entirely.

#### Scenario: Two versions of one program
- **WHEN** a creator imports versions `2024-1` and `2025-1` of the same program
- **THEN** both plans are stored and listed separately

#### Scenario: Re-import replaces
- **WHEN** a creator imports a plan whose program code and version already exist
- **THEN** the stored plan is replaced by the new file's content

### Requirement: Plans Are Organized in Semesters with Credit Limits
A plan SHALL be a list of numbered semesters. Each semester SHALL have a credit limit, the most credits that may be combined in it; when the file omits it, it SHALL equal the sum of the semester's item credits. An import whose items in a semester add up to more than its limit SHALL be rejected, naming the semester.

#### Scenario: Limit omitted
- **WHEN** a semester has no credit limit and its items add up to 16 credits
- **THEN** its stored limit is 16

#### Scenario: Items over the limit
- **WHEN** a semester declares a limit of 18 and its items add up to 20 credits
- **THEN** the import is rejected and the error names that semester

#### Scenario: Repeated semester number
- **WHEN** a file has two semesters with the same number
- **THEN** the import is rejected

### Requirement: Plan Items Carry Kind and Credits
Every item of a semester SHALL have a name, its own credits and a kind: a required subject, an elective slot or an emphasis slot. An item MAY carry a catalog code and a formation category. Item order within a semester SHALL be preserved.

#### Scenario: Elective slots
- **WHEN** a semester lists two items named "Electiva" of kind elective with 2 credits each
- **THEN** both are stored as separate elective slots counting 2 credits each

### Requirement: Prerequisites Refer to Items of the Same Plan
An item MAY list prerequisites and corequisites by the name of other items of the same plan, compared ignoring case, accents and extra spaces, and MAY carry a free-text requirement. A prerequisite SHALL be in an earlier semester and a corequisite in the same or an earlier one. A reference that matches no item, matches several, or breaks this order SHALL reject the import, naming it.

#### Scenario: Name written differently
- **WHEN** an item requires "Probabilidad y Estadística I" and the plan has an item "Probabilidad y estadística I"
- **THEN** the prerequisite is linked to that item

#### Scenario: Unknown prerequisite
- **WHEN** an item requires a name that no item of the plan has
- **THEN** the import is rejected and the error names the missing reference

#### Scenario: Free-text requirement
- **WHEN** an item requires "60% of the plan's credits approved"
- **THEN** the text is stored as the item's requirement without linking it to an item

### Requirement: Imports Report Catalog Matches
On import, each required-subject item SHALL be matched to a canonical catalog subject: by any of its catalog code aliases when given, otherwise by normalized name compared ignoring case, accents and extra spaces. Items without a match SHALL be reported and still stored. Elective and emphasis slots SHALL NOT be matched.

#### Scenario: Matched by name
- **WHEN** an item "Cálculo diferencial" has no catalog code and the catalog has a canonical subject with normalized name "calculo diferencial"
- **THEN** the item is stored with that subject's primary catalog code and counted as matched

#### Scenario: Matched by alias catalog code
- **WHEN** an item carries an alias catalog code belonging to a merged canonical subject
- **THEN** the item matches that subject and is counted as matched

#### Scenario: Not in the catalog
- **WHEN** no catalog subject matches an item
- **THEN** the import succeeds and the report lists the item as unmatched

### Requirement: Declared Totals Are Checked
A plan MAY declare its total credits. When the declared total differs from the sum of its item credits, the import SHALL succeed and the report SHALL show both values.

#### Scenario: Total mismatch
- **WHEN** a plan declares 164 credits and its items add up to 163
- **THEN** the plan is stored and the report states the declared and computed totals

### Requirement: Only Creators Change Plans
Importing and deleting plans SHALL require the creator role. Listing plans and reading one plan in full SHALL be public and SHALL contain no student data.

#### Scenario: Viewer tries to import
- **WHEN** a viewer sends a plan import
- **THEN** the request is refused with 403

#### Scenario: Reading a plan
- **WHEN** anyone requests a stored plan by program code and version
- **THEN** it receives the semesters with credit limits, items with kind, credits, category, catalog code, prerequisites, corequisites and requirement text

#### Scenario: Unknown plan
- **WHEN** a plan that does not exist is requested or deleted
- **THEN** the response is 404

### Requirement: Plan Items Have a Stable Key
Every item returned with a plan SHALL carry a key: its catalog code when it has one, otherwise its semester number, its name compared ignoring case, accents and extra spaces, and its occurrence among same-name items of that semester.

#### Scenario: Two elective slots in one semester
- **WHEN** semester 5 has two items named "Electiva"
- **THEN** their keys differ

#### Scenario: Matched subject
- **WHEN** an item is matched to catalog code "MATE1203"
- **THEN** its key is "MATE1203" in every plan version that contains it
