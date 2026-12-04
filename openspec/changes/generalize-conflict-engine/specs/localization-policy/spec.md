# Spec Delta

## MODIFIED Requirements

### Requirement: Day-of-Week Values Are English
The system SHALL accept, store, and return day-of-week values using English names (`Monday`, `Tuesday`, `Wednesday`, `Thursday`, `Friday`, `Saturday`, `Sunday`) across stored schedule blocks, course create/update/bulk-import payloads, and the schedule-generation `freetime` keys and `day_labels` response field. Spanish day names SHALL not be accepted or produced.

#### Scenario: Existing Spanish day values migrated
- **WHEN** the system is upgraded
- **THEN** no stored schedule block holds a Spanish day name
