# Tasks

## 1. Data model

- [x] 1.1 Models `Curriculum`, `CurriculumSemester`, `CurriculumItem` (design decision 1) registered in `app/models/__init__.py`; verify `Base.metadata` creates the three tables in the test SQLite database
- [x] 1.2 Alembic revision creating the three tables with cascading foreign keys and unique constraints, downgrade dropping them; verify `tests/test_migrations.py` (upgrade/downgrade round trip) passes
- [x] 1.3 Document the tables in `docs/DATABASE.md`; verify the columns listed match the revision

## 2. Import format and logic

- [x] 2.1 Pydantic file schema `app/schemas/curriculum.py` with the documented format in its docstring and the limits of design decision 6; verify unknown fields and out-of-range credits fail validation in tests
- [x] 2.2 `app/curricula.py::import_curriculum`: credit-limit defaulting and over-limit rejection, repeated semester rejection, prerequisite/corequisite resolution by folded name with order and ambiguity checks, catalog matching by code or unique name, declared-total check, replace on re-import; verify one test per scenario of `specs/curricula/spec.md` (limits, references, matching, totals, replace)

## 3. Entry points

- [x] 3.1 Router `/curricula`: public `GET` (summaries) and `GET /{program_code}/{version}` (full plan), creator `PUT` and `DELETE`, wired in `app/main.py`; verify viewer 403, unknown 404, path/body mismatch 400 and full-plan shape tests
- [x] 3.2 CLI `python -m app.curriculum_import validate|import FILE` printing the report (totals, unmatched, ambiguous) with exit code 1 on errors, `validate` rolling back; verify CLI tests for both commands
- [x] 3.3 Document the format, the endpoints, the CLI and where plan files live (outside the repository) in `docs/DEPLOYMENT.md` and `docs/ARCHITECTURE.md`; verify the documented commands run as written against a sample file

## 4. Integration

- [x] 4.1 Load the 2024-1 and 2025-1 Ingeniería Informática plans from files under `tools/` (gitignored) into the local database with the CLI; verify both are listed by `GET /curricula` and the report's unmatched items are reviewed
- [x] 4.2 Run the full backend suite with coverage; verify it passes

## Workflow follow-up

- Apply the revision in production with `backend/scripts/migrate_prod.sh check` / `upgrade` after review.
- Archive the change after implementation is reviewed.
