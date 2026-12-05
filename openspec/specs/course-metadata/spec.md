# course-metadata Specification

## Purpose

Describes subjects well enough for students to understand and find them.

## Requirements

### Requirement: Subjects Expose Descriptive Data
The system SHALL expose, when known, credits, description, area, attributes, keywords and prerequisite text of a subject, and SHALL indicate missing data as unknown instead of inventing it.

#### Scenario: Subject not yet detailed
- **WHEN** a subject has only offering data
- **THEN** it is shown without credits or description and nothing fails

### Requirement: Prerequisites Are Informative
The system SHALL show prerequisite text as published and SHALL NOT block selection or generation because of it. A link to another subject SHALL appear only for an unambiguous match.

#### Scenario: Generating with a prerequisite
- **WHEN** a student generates a schedule with a subject that has a prerequisite
- **THEN** the schedule is generated and the prerequisite is shown

#### Scenario: Ambiguous name
- **WHEN** the required name matches several subjects
- **THEN** only the text is shown

### Requirement: Creators Can Curate Descriptions and Keywords
A creator SHALL be able to add, edit and remove keywords and a description of a subject, within bounded sizes, and the source of each value SHALL be visible.

#### Scenario: Viewer attempts an edit
- **WHEN** a viewer tries to change keywords
- **THEN** the response is `403 Forbidden`

#### Scenario: Oversized keyword list
- **WHEN** more than 30 keywords are submitted
- **THEN** the response is `422`
