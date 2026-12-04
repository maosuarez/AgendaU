# Proposal

## Why

The catalog is typed or pasted by hand. The 2027-1 undergraduate offering (3,049 groups, 10,202 blocks) was read once from SIGA by driving a browser interactively. That has to become a repeatable script that a person runs and supervises, far faster than copying and pasting.

## What Changes

- Add an assisted extraction tool: a visible browser, the operator signs in, the script walks "Class Search" area by area and writes a snapshot file.
- It never runs unattended and never stores credentials.
- Add validation of the snapshot against SIGA's own counts.
- Add an operator command that previews the differences and publishes the snapshot to the catalog only after explicit confirmation.
- Import the snapshot already loaded in the `siga` schema as the first publication, reconciling the 47 existing groups.
- Accept imported groups that lack a schedule or an instructor.

## Capabilities

### New Capabilities
- `catalog-ingestion`: supervised extraction, snapshot validation and controlled publication.

### Modified Capabilities
- `courses`: imported groups may lack schedule or instructor; manual creation rules are unchanged.

## Impact

- **Order:** after `add-term-aware-catalog` and `generalize-conflict-engine`.
- **New:** `tools/siga/` (own `pyproject.toml`: Playwright, Pydantic, Typer, Rich); `backend/app/catalog_publish.py`.
- **Dependencies:** Playwright stays out of the backend and its deployment.
- **Security:** the repository is public; snapshots, browser profiles and unsanitized pages must never be committed.
- **External:** confirm that the university allows assisted automated reading of SIGA.
