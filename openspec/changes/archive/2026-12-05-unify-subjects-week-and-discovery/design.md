# Design

## Context

See `proposal.md` for motivation and capability boundaries. Currently:
- `subjects` stores one row per `catalog_code` (or `NULL` for manual subjects) with no uniqueness on normalized name, causing duplicate subject rows across codes and letter casings.
- `frontend/src/lib/my-week.ts` stores pinned course codes separately from `ScheduleGenerator`'s `scheduleDraft_v2`, while `FitContext` only evaluates single fixed codes.
- `/explore` and `/electives` are separate pages with nested scroll containers and separate data flows; `electives.py` relies on `ProgramElective` rather than the student's `ProfileCurriculum` and prerequisite-free filtering.
- `ScheduleDisplay` packs component, times, dates, and room into every calendar cell, and `/profile` hides 4 sections behind one tab panel.

## Goals / Non-Goals

**Goals:**
- Guarantee 1 canonical `Subject` per normalized name (`fold` + collapsed whitespace) with normalized display casing, retaining all `catalog_code`s as aliases.
- Unify "My week" and the Generator's working selection into one per-term client state and evaluate fit across valid partial combinations of that selection.
- Converge Explore and Electives into `/explore` with a single left Filter panel, a rich Area selection modal, no cramped nested scrollboxes, and study-plan + prerequisite-free elective filtering.
- Simplify generated calendar blocks to display only subject names while preserving full details in the right-hand Courses panel.
- Lay out `/profile` across the full width with full-page scrolling and all sections visible.

**Non-Goals:**
- Changing the core interval conflict model (`[start, end)` + date ranges) or saved/shared schedule JSON format.
- Requiring authentication changes or changing how SIGA snapshots are extracted externally.

## Decisions

### 1. Canonical Subjects and `subject_catalog_codes` Alias Table
- **Decision**: Add `subjects.normalized_name` (`String(255)`, unique) and a `subject_catalog_codes` table (`subject_id` FK -> `subjects.id` CASCADE, `catalog_code` unique). Keep `subjects.catalog_code` as the primary code for backward-compatible serialization.
- **Rationale**: Multiple university programs assign different catalog codes to the exact same course name (e.g., two "BASE DE DATOS" codes). A dedicated alias table preserves referential matching for SIGA snapshots, `ProgramElective`, `CurriculumItem`, and suggestion imports while unifying `Course.subject_id` and `SubjectSearch`.
- **Casing Normalization**: Collapse whitespace; when merging duplicates, prefer an existing accented/mixed-case spelling over ALL-CAPS. If only ALL-CAPS or all-lowercase exists, convert to readable Spanish sentence case while preserving Roman numerals (`I`–`XII`) and common technical acronyms (`CAD`, `IA`, `TI`, `TIC`, `SIG`, `POO`, `SQL`, `UML`, `ERP`, `API`, `UX`, `UI`, `IoT`). Keep `Course.subject` synchronized with the canonical `Subject.name`.
- **Alternatives considered**: Grouping only at query/generator time without merging `subjects` rows was rejected because duplicate rows would persist across `Explore`, `Courses`, and `Subject` detail pages.

### 2. Multi-Option Fit Context for Single-State Generator Selection
- **Decision**: Unify `scheduleDraft_v2` and `agendau.myWeek.v1` into a single per-term store (`agendau.week.v2` with automatic one-time migration of existing localStorage drafts). Extend `POST /catalog/fit` and `POST /electives/*` to accept `courses` (list of `{subject, profesores, codes}`) alongside `selected_codes` and `freetime`.
- **Evaluation algorithm**: Build `Option` pools for each active course in `courses` (respecting `profesores`/`codes` union filters and excluding `freetime` conflicts), then compute distinct valid partial combinations `(mask, meetings)` capped at 256 states. A candidate option `fits` if it is conflict-free against `freetime` and at least one partial combination; when evaluating a subject already present in `courses`, exclude that subject from the base partial combinations so its alternative sections can still be evaluated.
- **Rationale**: Matches the student's exact mental model ("My week = the schedule options I am building in the Generator") while keeping bitmask checks sub-millisecond.

### 3. Unified Explore & Electives with Plan-Based Eligibility
- **Decision**: Converge `/explore` and `/electives` at `/explore` (redirecting `/electives` -> `/explore?mode=electives`). Use one left Filter panel (with a modal `Dialog` for browsing areas) and a clean right workspace without nested scrollboxes. Switch between `Browse` and `Electives` modes, and in `Electives` mode use clean tabs (`Recommendations` / `Credit combinations`) so nothing is trapped in a half-height scroll pane.
- **Eligibility**: In `electives.py`, load the signed-in user's `ProfileCurriculum` (if any) and resolve all `kind == "subject"` items (by `catalog_code` alias and normalized name) into an excluded set. Unless a curated `Program` list is explicitly chosen, filter candidates to subjects NOT in that study plan and with zero published prerequisites (`not prerequisites` and `not prerequisite_codes`), and display a clear notice when no study plan is saved.

### 4. ScheduleDisplay & Profile Layout
- **Decision**: Keep the Courses + All options panel on the right in `ScheduleDisplay`, and strip week-grid block internals down to only the subject name (abbreviated below `@min-[4.5rem]`), relying on the right panel and mobile dialog for codes, times, dates, and rooms.
- **Decision**: Replace the `/profile` tab switcher with a full-width multi-section page (`Account details` + `Password`, full-width `Study plan`, and `My comments` + `Danger zone`) scrolling naturally with the page.

## Risks / Trade-offs

- **[Risk] Merging subjects with different `credits` or `component` sets** → Mitigation: In the migration, prefer non-null metadata from the row with richest metadata/mixed-case spelling and merge keywords without duplicates; `build_options` continues to pair across components present on the merged subject.
- **[Risk] Combinatorial explosion when computing partial combinations for `FitContext`** → Mitigation: Deduplicate partial states by `(mask, meetings)` and cap intermediate partial combinations at 256, sorting smallest-pool courses first just like `scheduling.combine`.
- **[Risk] Reverting a `CatalogPublication` after catalog code aliases were added** → Mitigation: Keep `catalog_publish` tracking subject field snapshots and cleanly syncing `subject_catalog_codes` on apply/revert.

## Migration Plan

1. Add Alembic revision creating `subject_catalog_codes` and `subjects.normalized_name`, deduplicating existing `subjects` by normalized name, normalizing display names and `courses.subject`, reassigning foreign keys (`courses`, `subject_keywords`), and filling missing metadata from duplicates.
2. Verify `test_migrations.py` (`compare_metadata` zero diff + backfill test with duplicate & casing variants).
3. Update backend endpoints and tests, then update frontend components, lint, and build.
