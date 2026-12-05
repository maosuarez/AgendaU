## MODIFIED Requirements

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
