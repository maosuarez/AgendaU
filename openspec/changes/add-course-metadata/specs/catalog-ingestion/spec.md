# Spec Delta

## ADDED Requirements

### Requirement: Subject Details Are Extracted Under Supervision
The tool SHALL read subject detail pages with the same supervision, credential and read-only rules as offering extraction, in resumable batches by area.

#### Scenario: Interrupted batch
- **WHEN** a details run is interrupted and started again
- **THEN** subjects already read are skipped

### Requirement: Imports Never Overwrite Manual Edits
Publishing details SHALL update only values whose source is SIGA.

#### Scenario: Curated description
- **WHEN** a creator edited a description and a new snapshot is published
- **THEN** the edited description remains
