## Why

AgendaU just went open source (MIT, public GitHub description/topics in English), but the product is still bilingual in an inconsistent way: UI copy, code comments, error/validation messages, docs, and stored day-of-week data are in Spanish, while the community files (CONTRIBUTING, CODE_OF_CONDUCT, SECURITY) and the `openspec/specs/` baseline are already in English. For the project to be genuinely approachable to an international contributor/user base, everything — UI, code, docs, and the data model's language-bearing values — needs to consistently be English.

## What Changes

- Translate all frontend user-facing copy (pages, components, toasts/errors, labels) from Spanish to English.
- Translate all backend user-facing strings (HTTP exception details, Pydantic validation messages) from Spanish to English. **BREAKING**: any API consumer or test asserting on exact Spanish error text (several exist verbatim in `openspec/specs/*/spec.md` scenarios, e.g. `"El código del curso ya existe"`) breaks.
- **BREAKING**: Translate the `CourseSchedule.day` enum from Spanish, accent-free values (`Lunes`..`Sabado`) to English (`Monday`..`Saturday`) everywhere: Pydantic validators, stored DB rows, the `/generate-schedules` request/response (`day_labels`, `freetime` keys), and the bulk-import format. Existing rows need a data migration (`UPDATE course_schedules SET day = ...` mapping table), and any external caller/spreadsheet using Spanish day names breaks.
- Translate code comments across `frontend/` and `backend/` to English.
- Translate `AGENTS.md`, `README.md`, `docs/*.md`, and `openspec/config.yaml`'s `context` field to English. Update `CONTRIBUTING.md`'s "Project language conventions" section, which currently documents Spanish as the primary language — that statement becomes wrong once this change lands and must be corrected in the same change.
- `openspec/specs/*/spec.md` already read in English; only the literal Spanish strings embedded in their `Scenario`/`Requirement` text (error messages, day names) need updating — tracked as delta specs below.
- Out of scope: translating existing Git history/commit messages, and any language-detection/i18n framework (this is a one-time full switch to English, not multi-language support).

## Capabilities

### New Capabilities
- `localization-policy`: a small governing spec stating the project's single-language (English) policy for UI copy, API messages, stored day-of-week values, and documentation, so future contributions have something explicit to check compliance against instead of an implicit convention.

### Modified Capabilities
- `auth`: signup/login/profile error message text (e.g. "El email ya está registrado", "Credenciales inválidas") changes to English equivalents.
- `courses`: error message text (code/day/time/overlap validation messages) changes to English; the `day` enum changes from Spanish to English values.
- `schedule-generation`: accepted/returned `day` values change from Spanish to English; `day_labels` in the response changes to English day names; `freetime` request keys change to English day names.
- `comments`: error message text changes to English.
- `saved-schedules`: error message text changes to English.
- `shared-schedules`: error message text changes to English.

## Impact

- **Frontend**: every page/component with visible copy (`frontend/src/app/**`, `frontend/src/components/**`), plus any hardcoded Spanish day names used for display (calendars, matrices, exports).
- **Backend**: `backend/app/schemas/*.py` (Pydantic error messages, `day` enum/validator), `backend/app/routers/*.py` (`HTTPException` detail strings), `backend/app/models/*.py` (comments only, not columns).
- **Database**: a one-time data migration to rewrite existing `course_schedules.day` values from Spanish to English. This should be sequenced together with (or immediately before/after) the `migrate-mysql-to-supabase` change, since that change already performs a full data migration — doing the day-name rewrite as part of that same migration step avoids migrating the data twice. See that change's design.md for the suggested sequencing note.
- **Excel export**: if the exported spreadsheet uses Spanish day headers today, those change to English too — visible to end users, not just internal.
- **openspec**: `openspec/config.yaml` context, `openspec/specs/*/spec.md` (delta updates for embedded Spanish strings/enum), `AGENTS.md`, `docs/*.md`, `README.md`, `CONTRIBUTING.md`.
