## Context

See `proposal.md` for motivation. Key constraints for the executing agent:

- Spanish today lives in four largely independent layers: (1) frontend UI copy, (2) backend user-facing message strings + the `day` enum, (3) code comments, (4) prose docs (`AGENTS.md`, `docs/`, `README.md`, `openspec/`). Layers 1-2 are behavior-visible (covered by spec deltas in this change); 3-4 are not.
- The `day` enum is the one piece of this change that touches persisted data, not just source code — see `openspec/specs/courses/spec.md` (validation) and `openspec/specs/schedule-generation/spec.md` (matrix/labels), both of which reference `Lunes`..`Sabado` today.
- `migrate-mysql-to-supabase` (separate change) already performs a full data export/import. Doing the day-value rewrite as part of that migration's transform step is strictly cheaper than a standalone `UPDATE` migration against MySQL now and another one against Supabase later.

## Goals / Non-Goals

**Goals:**
- Every Spanish string a user or API consumer can observe becomes English.
- Every Spanish code comment and doc becomes English.
- The `day` enum and all values derived from it (labels, freetime keys, stored rows) become English, consistently, with no code path left accepting a mix.

**Non-Goals:**
- No multi-language/i18n framework (no `next-intl`, no locale switcher). This is a one-time full cutover to English, not localization infrastructure.
- No rewrite of Git history or old commit messages.
- Not responsible for executing the data migration itself if `migrate-mysql-to-supabase` lands first or in the same window — see Decisions below on sequencing.

## Decisions

**Translate messages at the source, not with a translation layer.** Rejected building an i18n dictionary/lookup for error strings — the app has no multi-language requirement, so a dictionary would be pure overhead. Just replace the Spanish literal with the English literal everywhere it's hardcoded (`HTTPException(detail=...)`, Pydantic `Field`/validator messages, frontend strings).

**Day enum: rename values, keep the same column/type.** `CourseSchedule.day` stays a `String(20)` column; only the accepted/stored values change (`Lunes` → `Monday`, etc.). Rejected switching to a numeric weekday (0-6) or a native enum type — that's a larger, unrelated schema change and doesn't serve this change's goal (English text, not a different representation).

**Order of operations: docs/comments first, then backend messages+enum, then frontend, verified last.** Rationale:
1. Docs/comments are zero-risk (no behavior, no tests to break) — do first to shrink the remaining diff's noise.
2. Backend messages + `day` enum next, because the frontend currently displays backend error text verbatim in several places (per `docs/ARCHITECTURE.md`'s "manual JWT headers, no interceptor" pattern implies raw API responses reach the UI) and consumes `day_labels`/`freetime` keys directly — translating backend first means the frontend translation pass touches each of those call sites once, correctly, instead of twice.
3. Frontend UI copy last.
4. Re-run backend `pytest` and frontend `npm run build` + a manual click-through of each flow (signup/login, generate schedule, save/share, comment, course CRUD + bulk import, admin user management) as the final verification pass — grep alone won't catch a Spanish string embedded in JSX text that isn't a literal (e.g. built from a template).

**Sequencing with `migrate-mysql-to-supabase`.** Recommend landing this change's day-enum rewrite in the same maintenance window as the Supabase data migration, doing the value rewrite as a transform step during that migration's export→import (see that change's design.md). If the Supabase migration is delayed, this change can still ship the day-enum rewrite standalone against the current MySQL database via a one-off `UPDATE course_schedules SET day = CASE day WHEN 'Lunes' THEN 'Monday' ... END` — just don't do it twice.

## Risks / Trade-offs

- **[Risk] Frontend/backend day-enum mismatch during rollout** (frontend deployed before backend, or vice versa) would reject every schedule generation/course-creation request. **Mitigation**: deploy backend and frontend together for this change; it's not a rolling-compatible change by design (this is explicitly marked BREAKING in the proposal).
- **[Risk] Stale cached data** — the frontend persists a schedule-generator "draft" (selected courses + free time) to `localStorage` (see `AGENTS.md` / recent commit history). A draft saved before this change with Spanish day keys will silently mismatch after deploy. **Mitigation**: either version the localStorage key (e.g. append a version suffix) so old drafts are ignored, or write a one-time client-side migration that remaps known Spanish keys to English on load. Flagged as an explicit task.
- **[Risk] Excel export format changes** for anyone with saved/exported files expecting Spanish headers — acceptable, cosmetic, no mitigation needed beyond noting it in the proposal.
- **[Trade-off] No backward compatibility for Spanish day names.** Rejected accepting both languages permanently (i.e., normalizing Spanish input to English internally) because it defeats the point of this change (a single, consistent language) and keeps dead code around indefinitely. A short-lived compatibility shim was considered and rejected as unnecessary complexity for a project without external third-party API consumers today.

## Open Questions

- Are there any real external consumers of the API (mobile app, integration, scraper) that depend on the current Spanish `day` values or error text? If yes, they need advance notice before this ships since it's a breaking change with no compatibility window. Assumed "no" for this plan (no evidence of external consumers in the repo), but the executing agent/team should confirm before shipping.
