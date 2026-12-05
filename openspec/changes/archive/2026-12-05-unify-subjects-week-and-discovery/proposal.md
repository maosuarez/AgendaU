# Proposal

## Why

Students currently face fragmented mental models and cramped layouts across discovery, scheduling, and profile views:
1. Same-name subjects with different catalog codes or letter casing (e.g., two "BASE DE DATOS" entries or uppercase/lowercase variants) are split into separate subjects, preventing the generator from combining all their sections.
2. "My week" uses a separate pinned-sections store disconnected from the Generator's flexible course cards, confusing students when their Generator selection does not count toward fit checks.
3. Explore and Electives are two separate pages with cramped nested scroll areas (including a redundant second area panel in Explore) and elective rules that rely on separate curated lists rather than the student's saved study plan and prerequisite-free eligibility.
4. Generated schedule blocks pack too much metadata into narrow grid cells, while the Profile page hides account settings and the study plan behind a small tab switcher.

## What Changes

- **Subject deduplication and name normalization** (**BREAKING** internal schema change via Alembic migration):
  - Deduplicate `subjects` to exactly one row per normalized name (ignoring case, accents, and extra whitespace), normalizing uppercase/lowercase variants into clean display casing and keeping `Course.subject` in sync.
  - Introduce a `subject_catalog_codes` alias table so a single merged `Subject` retains all associated `catalog_code`s for catalog ingestion, metadata curation, prerequisites, and curriculum matching.
  - **BREAKING**: `GET /courses/search/subjects` returns one entry per canonical subject name, and `ScheduleGenerator` combines all active groups across its catalog codes instead of raising `AmbiguousSubjectError` when a name has multiple codes.
- **Single-state "My week" tied to the Generator**:
  - Unify the student's working selection into one client store representing the Generator's courses (with optional section/professor filters) and blocked free-time hours, removing the separate pinned-card mode in `ScheduleGenerator`.
  - Update `POST /catalog/fit` and `POST /electives/*` so fit evaluation tests whether a candidate subject or section is compatible with at least one conflict-free combination of the student's current Generator courses and free time.
  - Adding a subject or section from Explore or Courses creates or updates a standard Generator course card rather than a separate pinned card.
- **Unified Explore & Electives view with Area modal and plan-aware eligibility**:
  - Converge `/explore` and `/electives` into `/explore` (with `/electives` redirecting to `/explore?mode=electives` and one navigation link).
  - Replace the two-panel left sidebar with a single Filter panel and a rich Area selector modal showing area names, codes, and subject counts.
  - Redesign the electives workflow without nested scrollboxes, keeping everything within the viewport width.
  - In Electives mode, filter candidates to offered subjects **not in the student's saved study plan (`Curriculum`)** and **with no published prerequisites** (displaying an informational notice when no study plan is saved in Profile), while still excluding already passed or currently selected subjects.
- **Clean week-grid blocks in generated schedules**:
  - Render only the subject name (or abbreviation in ultra-narrow columns) inside the weekly calendar blocks in `ScheduleDisplay`, keeping all codes, components, professors, times, dates, and locations in the right-hand Courses panel (and mobile dialog).
- **Full-scroll Profile layout**:
  - Remove the cramped tab selector in `/profile` and lay out all sections (Account Details, Study Plan, Password/Security, My Comments, Danger Zone) across the full available width with natural page scrolling.

## Capabilities

### New Capabilities
<!-- None; all behavior extends or modifies existing capabilities. -->

### Modified Capabilities
- `courses`: Subject lookup and search return one canonical entry per normalized subject name across all its catalog code aliases.
- `catalog-ingestion`: Catalog publication resolves groups and subject metadata across multiple catalog code aliases belonging to one normalized subject name, and normalizes subject display names.
- `curricula`: Curriculum subject matching uses canonical subject names and catalog code aliases without ambiguity.
- `schedule-generation`: Schedule generation merges groups across all catalog codes of a subject name instead of failing as ambiguous.
- `schedule-fit`: "My week" fit evaluation accepts the Generator's flexible course selection and free time as a single state, marking a candidate as fitting when it works with at least one valid combination of the current selection.
- `elective-discovery`: Electives integrate into the unified Explore flow, use the Generator's single-state week, and treat offered subjects outside the user's saved study plan that have no published prerequisites as eligible electives.
- `topic-search`: Subject search supports excluding/filtering cleanly within the unified Explore & Electives experience and indexes merged subjects once.
- `profile-curriculum`: The Profile page presents the Study Plan and all account sections in a full-width, full-scroll layout rather than inside a tab switcher.

## Impact

- **Backend**: New Alembic migration to create `subject_catalog_codes`, add `subjects.normalized_name`, and merge existing duplicate subjects/names safely; updates to `app/models/subject.py`, `app/catalog.py`, `app/catalog_publish.py`, `app/subject_details.py`, `app/subject_search.py`, `app/curricula.py`, `app/electives.py`, `app/routers/courses.py`, `app/routers/schedule.py`, `app/routers/fit.py`, `app/routers/electives.py`, `app/schemas/fit.py`, `app/schemas/electives.py`, and tests.
- **Frontend**: Unified `frontend/src/lib/my-week.ts` (single generator/week store), `frontend/src/components/schedule-generator.tsx`, `frontend/src/components/schedule-display.tsx`, `frontend/src/components/navbar.tsx`, `frontend/src/app/explore/page.tsx`, `frontend/src/app/electives/page.tsx` (redirect), `frontend/src/app/courses/page.tsx`, `frontend/src/app/profile/page.tsx`.
