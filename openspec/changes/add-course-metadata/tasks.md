# Tasks

## 1. Investigation

- [ ] 1.1 In a supervised session, verify the detail page ids from the catalog browser and the attribute search; verify findings are written in design.md
- [ ] 1.2 Save sanitized fixtures of a detail page with and without prerequisite; verify no personal data

## 2. Extraction and storage

- [ ] 2.1 Extend the snapshot schema and add `siga details`; verify resume and parser tests
- [ ] 2.2 Alembic revision for credits, description, attributes, keywords and prerequisite text with source; verify upgrade, downgrade and `docs/DATABASE.md`
- [ ] 2.3 Publish details preserving manual values; verify the overwrite test
- [ ] 2.4 Unambiguous prerequisite linking; verify match and ambiguity tests

## 3. API and interface

- [ ] 3.1 Subject detail endpoint and creator editing with bounds; verify auth and 422 tests
- [ ] 3.2 Subject detail view with prerequisites and sources; verify unknown data, mobile width, lint and build

## 4. Data

- [ ] 4.1 Run and publish the first areas; verify a sample of 20 subjects against SIGA
