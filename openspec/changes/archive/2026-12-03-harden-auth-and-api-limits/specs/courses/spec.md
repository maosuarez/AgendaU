# Spec Delta

## ADDED Requirements

### Requirement: Bulk Import Row Errors Do Not Expose Internals
In `POST /courses/bulk`, a row that fails a validation rule SHALL report that rule's message as its `detail`. A row that fails with any unexpected error SHALL report the generic detail "Unexpected error while importing this row.", and the exception SHALL be logged server-side and never included in the response.

#### Scenario: Unexpected database error on a row
- **WHEN** inserting a row raises an unexpected exception (for example a driver or integrity error not covered by validation)
- **THEN** that row appears in `errors` with detail "Unexpected error while importing this row.", the exception text does not appear anywhere in the response, and the other rows are still processed

#### Scenario: Validation error keeps its message
- **WHEN** a row has a duplicate course code
- **THEN** that row's `detail` is the duplicate-code validation message
