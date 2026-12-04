# localization-policy Specification

## Purpose
Establishes English as the single language for all user-facing text, API messages, stored day-of-week values, code comments, and documentation, so future contributions have an explicit, checkable standard instead of an implicit convention.

## Requirements

### Requirement: All User-Facing Text Is English
The system SHALL present all user-facing text — frontend UI copy, toasts/errors, and API error/validation message strings returned to clients — in English. No Spanish user-facing strings SHALL remain in `frontend/src/**` or `backend/app/**`.

#### Scenario: API validation error
- **WHEN** any request fails validation or a business rule (e.g. duplicate course code, wrong password, unauthorized role)
- **THEN** the returned error detail is in English

#### Scenario: Frontend copy
- **WHEN** a user views any page or component in the app
- **THEN** all visible labels, buttons, messages, and toasts are in English

### Requirement: Day-of-Week Values Are English
The system SHALL accept, store, and return day-of-week values using English names (`Monday`, `Tuesday`, `Wednesday`, `Thursday`, `Friday`, `Saturday`, `Sunday`) across stored schedule blocks, course create/update/bulk-import payloads, and the schedule-generation `freetime` keys and `day_labels` response field. Spanish day names SHALL not be accepted or produced.

#### Scenario: Existing Spanish day values migrated
- **WHEN** the system is upgraded
- **THEN** no stored schedule block holds a Spanish day name

### Requirement: Documentation and Code Comments Are English
The system's documentation (`README.md`, `AGENTS.md`, `docs/*.md`, `openspec/specs/*/spec.md`, `openspec/config.yaml` context) and source code comments (`frontend/**`, `backend/**`) SHALL be written in English.

#### Scenario: New contribution
- **WHEN** a contributor reads `AGENTS.md`, any `docs/*.md` file, or a code comment
- **THEN** the content is in English
