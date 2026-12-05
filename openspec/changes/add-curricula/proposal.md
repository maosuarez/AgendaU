# Proposal

## Why

A program's study plan (pensum) changes over time, and each student follows the plan that was in force when they enrolled (for example, a 2024-1 and a 2025-1 plan of the same program differ in subjects, credits, semesters and prerequisites). Today the platform only knows the term's offering and curated elective lists, so it cannot tell which subjects a student still needs, check that those subjects exist in the catalog, or respect the credit limit of a semester. Storing plans is the base for letting a student pick their plan, mark what they passed and get better-structured recommendations later.

## What Changes

- Hold study plans per program and plan version, imported by creators from a generic file that each installation prepares from its own curriculum documents (no university-specific data in the repository).
- A plan is a list of semesters; each semester has a credit limit (the most credits that may be combined in it) and items with their own credits.
- An item is a required subject, an elective slot or an emphasis slot. It may carry a catalog code; otherwise the import tries to match it to a catalog subject by name. Items that match nothing are reported, not rejected.
- Items may name prerequisites and corequisites (other items of the same plan) and a free-text requirement (e.g. "60% of the plan's credits approved"), plus an optional formation category.
- The import validates the file (unique semester numbers, item credits within the semester limit, prerequisites that point to existing earlier items) and reports totals and catalog matches.
- Public read endpoints list plans and return one plan in full; a CLI loads a file for operators.
- No user interface and no student data in this change: choosing a plan and marking passed subjects come in a later change and stay on the device, as elective discovery already does.

## Capabilities

### New Capabilities
- `curricula`: versioned study plans per program (semesters, credit limits, items, credits, prerequisites) and their catalog matching.

### Modified Capabilities

None.

## Impact

- **Order:** after `add-elective-explorer` and `add-course-metadata` (archived).
- **Code:** models `curricula`, `curriculum_semesters`, `curriculum_items` + Alembic revision; schema `app/schemas/curriculum.py`; shared import logic `app/curricula.py`; router `/curricula` (`GET`, `GET /{program}/{version}`, creator `PUT`/`DELETE`); CLI `python -m app.curriculum_import`.
- **Data:** each installation keeps its plan files outside the repository (`tools/`, gitignored).
- **Docs:** `docs/DATABASE.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md` (import runbook).
