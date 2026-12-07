# Database — Schema and Models

> Reference documentation (columns, types, engine). Business validation rules
> (uniqueness, ranges, overlaps) live as requirements in
> [`openspec/specs/`](../openspec/specs/) — that is the source of truth in case
> of conflict.

## Relationship Diagram

```
Term     1──< * Course >── 1 Subject 1──< * SubjectKeyword
Teacher  1──< * Course (primary instructor)
                   │
                   ├──< * CourseSchedule ──< * ScheduleInstructor >── 1 Teacher
                   │
                   └──< * Comment (optional)

Profile  1──< * Comment
Term     1──< * CatalogPublication (snapshot publications, revertible)
Program  1──< * ProgramElective (catalog_code → Subject.catalog_code, not a FK)
```

## Entities

### Profile

Table `profiles`. Represents a system user.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Unique user ID |
| name | String(100) | — | No | — | User's name |
| email | String(120) | UNIQUE | No | — | Unique email |
| password_hash | String(255) | — | No | — | Secure hash (bcrypt/scrypt) |
| bio | String(255) | — | Yes | NULL | Optional bio |
| role | Enum (UserRole) | — | No | viewer | `creator` (write) \| `viewer` (read) |
| created_at | DateTime | — | No | NOW() | Creation timestamp (UTC) |
| updated_at | DateTime | — | Yes | NOW() | Last update timestamp |

**Constraints**:
- Unique email (two users cannot have the same email)
- Role must be only `creator` or `viewer`

---

### Teacher

Table `teachers`. Represents an instructor/professor.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Unique teacher ID |
| full_name | String(200) | — | No | — | Full name |

**Constraints**:
- `full_name` is effectively unique (no duplicate teacher records in code)

**Note**: Teachers are created on-demand when a course is created (via `get_or_create_teacher`).

---

### Term

Table `terms`. An academic period such as `2027-1`.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Term ID |
| code | String(20) | UNIQUE | No | — | Term code, e.g. `2027-1` |
| name | String(100) | — | Yes | NULL | Optional label |
| is_active | Boolean | — | No | false | At most one term is active; reads default to it |

---

### Subject

Table `subjects`. The catalog entity (asignatura) that course groups belong to.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Subject ID |
| catalog_code | String(40) | UNIQUE | Yes | NULL | Subject area + catalog number, e.g. `MATFISEI21302`; NULL for subjects created from manual data until ingestion reconciles them |
| name | String(255) | — | No | — | Full name; **not** unique (several catalog codes share a name) |
| career | String(20) | — | Yes | NULL | Academic career, e.g. `PREG` |
| area_code | String(20) | INDEX | Yes | NULL | Subject area code of its catalog code, set by publication |
| area_name | String(100) | — | Yes | NULL | Human label of the area (snapshot `areas[].name`) |
| credits | Integer | — | Yes | NULL | Credits (0–60); NULL = unknown |
| description | Text | — | Yes | NULL | Description; NULL = unknown |
| description_source | String(10) | — | Yes | NULL | `catalog`, `manual` or `suggested`; publications never overwrite `manual` |
| attributes | JSON | — | Yes | NULL | Course attributes as received (list of strings) |
| prerequisites | Text | — | Yes | NULL | Prerequisite text as published; informative only, never enforced |
| prerequisite_codes | JSON | — | Yes | NULL | Catalog codes the prerequisite names, when the snapshot gives them |

Descriptive columns were added by Alembic revision `e5c2a8f41d63` (openspec change `add-course-metadata`). A snapshot field left out keeps the stored value.

### SubjectKeyword

Table `subject_keywords`. Search keywords of a subject.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Row ID |
| subject_id | Integer | FOREIGN KEY (`ON DELETE CASCADE`) | No | — | Subject |
| keyword | String(50) | UNIQUE with `subject_id` | No | — | Keyword as typed |
| source | String(10) | — | No | — | `manual` (a creator) or `suggested` (offline suggestion file) |

---

### Course

Table `courses`. A course **group**: one offering (class number) of a subject
within a term. The table keeps its historical name and every existing id, so
comments keep pointing at their course.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Group ID |
| subject | String(255) | — | No | — | Subject name, denormalized from `subjects.name` for existing queries |
| code | Integer | UNIQUE with `term_id` | No | — | Class number (4-5 digits), unique within a term |
| teacher_id | Integer | FOREIGN KEY | Yes | NULL | Primary instructor |
| term_id | Integer | FOREIGN KEY | No | — | Term of the group |
| subject_id | Integer | FOREIGN KEY | No | — | Subject of the group |
| section | String(20) | — | Yes | NULL | Section as published, e.g. `1-LEC` |
| component | String(10) | — | Yes | NULL | `LEC`, `LAB`, `PRA`, `TAL`, `SEM` |
| status | String(20) | — | Yes | NULL | Offering status, e.g. `Abierta` |
| is_active | Boolean | — | No | true | False when the group is no longer offered |

**Constraints**:
- `uq_course_term_code`: `(term_id, code)` is unique; the same class number may exist in another term
- A group created without explicit term or subject is assigned the active term and a subject matched by exact name (`app/catalog.py`)

---

### ScheduleInstructor

Table `schedule_instructors`. Instructors of a schedule block; a block may have several.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Row ID |
| schedule_id | Integer | FOREIGN KEY (`ON DELETE CASCADE`) | No | — | Block |
| teacher_id | Integer | FOREIGN KEY | No | — | Instructor |
| position | Integer | — | No | 0 | Order as published; 0 = primary |

`(schedule_id, teacher_id)` is unique. `courses.teacher_id` remains the primary
instructor returned as `teacher_full_name`.

---

### CourseSchedule

Table `course_schedules`. A meeting (block) of a course group.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Unique block ID |
| course_id | Integer | FOREIGN KEY | Yes | NULL | Reference to the course group |
| day | String(20) | — | Yes | NULL | English weekday, `Monday` … `Sunday`; NULL when "to be determined" |
| start_time | Time | — | Yes | NULL | Start time (any time of day); NULL when "to be determined" |
| end_time | Time | — | Yes | NULL | End time, after `start_time`; NULL when "to be determined" |
| start_date | Date | — | Yes | NULL | First date of the block; NULL means the whole term |
| end_date | Date | — | Yes | NULL | Last date of the block; NULL means the whole term |
| location | String(200) | — | Yes | NULL | Classroom |

**Rules for manually created/updated blocks** (`POST/PUT /courses`, bulk import):
- `day` is one of `Monday` … `Sunday`; `start_time`/`end_time` are `HH:MM` with the end after the start (no time window)
- dates are optional; when given, both are present and `end_date` is not before `start_date`
- the course's own blocks may not overlap: same weekday, `[start, end)` times overlapping, within overlapping date ranges
- a block may not overlap, in the same term and dates, a block of the same teacher on another course

Only groups published from a catalog snapshot may have blocks without day or time. Schedule generation compares blocks as dated time intervals (`app/scheduling/`); a block without day or time never causes a conflict.

---

### Comment

Table `comments`. User feedback on courses/teachers.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Unique comment ID |
| profile_id | Integer | FOREIGN KEY | No | — | Reference to the authoring user |
| course_id | Integer | FOREIGN KEY | Yes | NULL | Reference to the course (optional) |
| content | String(500) | — | No | — | Comment text (max 500 characters) |
| created_at | DateTime | — | No | NOW() | Creation timestamp (UTC) |

**Constraints**:
- `profile_id` is always a valid reference (validated upon creation)
- `course_id` can be NULL (general comment with no association)
- `content` non-empty, max 500 characters

### AuthAttempt

Table `auth_attempts`. One row per failed login or per signup attempt, used by the login/signup rate limits (`app/rate_limit.py`). Kept in the database so the limits hold across Vercel instances and uvicorn workers. Not related to any other table.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Row ID |
| scope | String(20) | — | No | — | `login_user`, `login_ip` or `signup_ip` |
| key | String(255) | — | No | — | Normalized username (trimmed, lowercased) or client IP |
| created_at | DateTime (no time zone) | — | No | Set by the app | Naive UTC timestamp of the attempt |

**Indexes**: `ix_auth_attempts_scope_key_created` (`scope`, `key`, `created_at`) for the window counts, `ix_auth_attempts_created_at` for pruning.

**Retention**: rows older than 60 minutes (the longest window) never affect a decision. They are deleted for the same scope and key on every insert, and globally on about 1 in 50 inserts. Added by Alembic revision `3c1e9a7d2b4f`.


### CatalogPublication

Table `catalog_publications`. One row per catalog snapshot published with `python -m app.catalog_publish publish` (openspec change `add-siga-ingestion`). It stores what the publication created and the previous state of everything it changed, so `revert` can undo it. Added by Alembic revision `d4b7e1f90a52`.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Run id shown by `runs` |
| term_id | Integer | FK → terms.id | No | — | Term the snapshot belongs to |
| created_at | DateTime (time zone) | — | No | NOW() | When it was published |
| source | String(40) | — | No | — | Snapshot's `source` field (free text: where the data came from) |
| snapshot_sha256 | String(64) | — | No | — | Hash of the snapshot file |
| extracted_at | String(40) | — | Yes | NULL | When the snapshot's data was read from its source |
| counts | JSON | — | No | — | `new`, `changed`, `unchanged`, `inactivated`, subjects/teachers created, warnings |
| previous_state | JSON | — | No | — | Ids created (courses, subjects, teachers) and the previous rows of changed subjects and courses, blocks and instructors included |
| reverted_at | DateTime (time zone) | — | Yes | NULL | Set by `revert` |

Published groups may have no primary instructor (`courses.teacher_id` NULL), no scheduled time and more than 10 blocks; the manual creation rules still apply to `POST/PUT /courses`.
---

### Program and ProgramElective

Tables `programs` and `program_electives` (Alembic revision `f6d3b9a52e74`, openspec change `add-elective-explorer`). Curated elective lists per academic program, imported by creators; no student data.

| Column (`programs`) | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Program ID |
| code | String(40) | UNIQUE | No | — | Program code from the import file |
| name | String(200) | — | No | — | Program name |
| version | String(40) | — | Yes | NULL | Plan version shown to students |
| categories | JSON | — | No | — | `[{"name", "required_credits"}]` in file order |
| imported_at | DateTime (time zone) | — | No | now | Last import |

| Column (`program_electives`) | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Row ID |
| program_id | Integer | FOREIGN KEY (`ON DELETE CASCADE`) | No | — | Program |
| category | String(100) | UNIQUE with `program_id`, `catalog_code` | No | — | Category name |
| catalog_code | String(40) | — | No | — | Subject catalog code (known to the catalog at import) |

---

### Curriculum, CurriculumSemester and CurriculumItem

Tables `curricula`, `curriculum_semesters` and `curriculum_items` (Alembic revision `a1c4e7f20b85`, openspec change `add-curricula`). Study plans (pensums) per program and plan version, imported from a file; re-importing a program code + version replaces the plan. No student data.

| Column (`curricula`) | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Plan ID |
| program_code | String(40) | UNIQUE with `version` | No | — | Program code from the import file |
| program_name | String(200) | — | No | — | Program name |
| version | String(40) | — | No | — | Plan version, e.g. `2025-1` |
| effective_from | String(40) | — | Yes | NULL | First term the plan applies to, as printed |
| total_credits | Integer | — | Yes | NULL | Total declared by the document (may differ from the items' sum) |
| notes | Text | — | Yes | NULL | Free notes from the file |
| imported_at | DateTime (time zone) | — | No | now | Last import |

| Column (`curriculum_semesters`) | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Row ID |
| curriculum_id | Integer | FOREIGN KEY (`ON DELETE CASCADE`) | No | — | Plan |
| number | Integer | UNIQUE with `curriculum_id` | No | — | Semester number |
| credit_limit | Integer | — | No | — | Most credits that may be combined in the semester (defaults to the items' sum) |

| Column (`curriculum_items`) | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| id | Integer | PRIMARY KEY | No | Auto | Row ID |
| semester_id | Integer | FOREIGN KEY (`ON DELETE CASCADE`) | No | — | Semester |
| position | Integer | — | No | — | Order within the semester (file order) |
| name | String(200) | — | No | — | Name as printed in the plan |
| kind | String(10) | — | No | — | `subject`, `elective` or `emphasis` |
| credits | Integer | — | No | — | Credits of the item |
| category | String(60) | — | Yes | NULL | Formation category, as printed |
| catalog_code | String(40) | — | Yes | NULL | Matched catalog subject (by code or unique name at import); NULL when unmatched or a slot |
| requirement_text | Text | — | Yes | NULL | Free-text requirement, e.g. "60% of credits approved" |
| prerequisite_ids | JSON | — | No | `[]` | Ids of items of the same plan in earlier semesters |
| corequisite_ids | JSON | — | No | `[]` | Ids of items of the same plan in the same or earlier semesters |

### profile_curricula

Table `profile_curricula` (Alembic revision `b7d2e9f41c06`, openspec change `add-profile-curriculum`). The study plan a user chose and the plan items they marked as passed; at most one row per profile, deleted with the profile. Grades are never stored.

| Column | Type | Constraint | Nullable | Default | Description |
|---|---|---|---|---|---|
| profile_id | Integer | PRIMARY KEY, FOREIGN KEY `profiles.id` (`ON DELETE CASCADE`) | No | — | Owner |
| program_code | String(40) | — | No | — | Chosen plan's program code (not a FK: re-imports recreate `curricula` rows) |
| version | String(40) | — | No | — | Chosen plan's version |
| passed_keys | JSON | — | No | `[]` | Item keys marked passed (at most 400): the catalog code, or `s{semester}:{folded name}#{n}` for items without one |
| extra_subjects | JSON | — | No | `[]` | Passed catalog subjects that are not plan items (at most 60): `[{catalog_code, name, slot_key}]`, canonical code; `slot_key` is the elective/emphasis item it fills (unique, also added to `passed_keys`) or null. Revision `d9e2f7a13c58`, openspec change `study-plan-admin-and-passed-subjects` |
| updated_at | DateTime(tz) | — | No | now() | Last save |

---

## Conventions

### Schedule Language

**Days in Database**: English, capitalized
- Valid: `Monday`, `Tuesday`, `Wednesday`, `Thursday`, `Friday`, `Saturday`, `Sunday`
- Course create/update (`/courses`, bulk import) rejects any other value
- NULL only for catalog meetings "to be determined"

**Days in schedule generation**: `app/scheduling.parse_weekday` reads English
names in any case; Spanish names are not accepted (spec: localization-policy).
The production data was rewritten to English on 2026-12-02.

### Schedule Grid (response only)

Generation does not use a matrix: meetings are dated time intervals
(`app/scheduling/`). The response still carries a weekly grid for display and
for schedules saved before exact blocks existed:
- `schedule_matrix`: rows = hours, columns = weekdays; a cell holds the subject
  name(s) of meetings overlapping that hour (`" / "` joins two), `""` when free
- `hour_labels` (`"7:00"` …) cover at least 07:00–19:00 and grow to fit early or
  evening meetings; `day_labels` cover at least Monday–Saturday and add Sunday
  when needed
- `blocks` lists every scheduled meeting with exact times and dates; the grid
  ignores dates

### Timestamps

All tables with `created_at` use:
- **Type**: DateTime with timezone (UTC)
- **Default Function**: `func.now()` (SQLAlchemy) — gets current server timestamp
- **JSON Format**: ISO 8601 (e.g., "2024-01-15T10:30:00Z")

---

## Database Selection

The backend supports two engines in `app/database.py` (evaluated at import-time).
Any other `DB_ENGINE` value fails at startup.

| Context | Engine | How |
|---|---|---|
| Tests | SQLite in-memory | `ENV=test` (always, ignores `DB_ENGINE`) |
| `uvicorn` without Docker | SQLite file | `DB_ENGINE=sqlite` (the default) |
| Local Docker | Postgres 17 container | `DB_ENGINE=postgres`, `DATABASE_URL=postgresql://agendau@db:5432/agendau` (set by `docker-compose.yml`) |
| Production (Vercel) | Supabase Postgres | `DB_ENGINE=postgres`, `DATABASE_URL` = transaction pooler (port 6543) |

### SQLite (Development and Testing)

**Activation**:
- `ENV=test` → Always SQLite in-memory (ignores `DB_ENGINE`)
- `DB_ENGINE=sqlite` (default when unset) → SQLite file at `SQLITE_PATH` (default: `./data/dev.db`)

**Advantages**:
- No external dependencies
- Inline transactions (ideal for development)
- Hot-reload without disconnections

**Limitations**:
- Limited concurrency (file-level lock)
- Does not support all PostgreSQL features (e.g., ILIKE is simulated)

---

### PostgreSQL (Local Docker and Supabase production)

**Activation**:
- `DB_ENGINE=postgres` + `DATABASE_URL`
- Production: Supabase connection pooler, port 6543, transaction mode
- Local Docker: the Compose `db` service (`postgres:17-alpine`, trust auth, port not published to the host)

**Configuration**:
```python
# Connection URL (example, driver forced to psycopg3)
postgresql+psycopg://postgres.<project-ref>:<password>@<pooler-host>:6543/postgres
```

`database.py` accepts `DATABASE_URL` in either `postgres://` or `postgresql://`
form (as Supabase provides it) and rewrites the scheme to
`postgresql+psycopg://` so SQLAlchemy uses the psycopg3 driver.

**Connection pooling**: the engine is created with `poolclass=NullPool` — a
serverless function process is short-lived, so the app-level pool is
disabled and connection pooling is delegated entirely to Supabase's
Supavisor pooler underneath. Schema migrations (Alembic) use a **separate**,
**direct** connection (port 5432, `MIGRATION_DATABASE_URL`) instead of the
pooler, since DDL and long-lived migration sessions don't work reliably in
transaction-mode pooling.

**SSL**: Supabase connections use `sslmode=require` by default; no custom CA
bundle is needed. The local Docker Postgres has no SSL (internal network only).

**Local Docker trade-off**: the same `NullPool` engine is used against the
local container, so each request opens a fresh connection (about a millisecond
on the Docker network). Acceptable for a single local user.

**Type mapping**: every column in `app/models/` uses generic SQLAlchemy
types (`Integer`, `String(n)`, `Time`, `DateTime`, `Enum`, `JSON`) — all map
directly to native Postgres equivalents (Postgres additionally gets a real
`CREATE TYPE ... AS ENUM` for `Profile.role`, backed by the `userrole` enum
type). No column type had to change for this engine.

**History**: production ran on Azure Database for MySQL until 2026. The MySQL
engine, `PyMySQL`, and the `DB_SSL_CA` certificate logic were removed in the
`migrate-mysql-to-supabase` cleanup (see
`openspec/changes/archive/2026-12-02-migrate-mysql-to-supabase/`). Supabase
production started from an empty database; no MySQL data was carried over.

---

## Table Creation

- `ENV=test`: `Base.metadata.create_all` builds the schema from the models.
- `ENV=local`: `app/db_upgrade.py` brings the schema to the latest Alembic
  revision (`entrypoint.sh` in Docker, `app/main.py` without Docker). An empty
  database is migrated from scratch; a database created by an older version
  with `create_all` (no `alembic_version` table) is stamped with the revision
  matching its tables and then upgraded. Run it by hand with
  `python -m app.db_upgrade`.
- `ENV=production`: nothing is created automatically; run
  `backend/scripts/migrate_prod.sh`.

---

## Indexes

**Currently not defined in models** (SQLAlchemy allows adding them via `Index`). Recommendations if performance issues arise:

- `Course.code` (search by code)
- `Course.subject` (subject search)
- `Comment.profile_id`, `Comment.course_id` (filters)
- `CourseSchedule.course_id` (eager loading)
- `Profile.email` (login)

---

## Example: Create a Course

API flow:

```json
POST /courses/
{
  "subject": "Cálculo I",
  "code": 1001,
  "teacher_name": "Dr. Juan Pérez",
  "schedules": [
    {"day": "Monday", "start_time": "08:00", "end_time": "10:00"},
    {"day": "Wednesday", "start_time": "08:00", "end_time": "10:00"}
  ]
}
```

Backend:
1. Validates `code` is a 4-digit unique integer
2. Creates or finds `Teacher` with `full_name = "Dr. Juan Pérez"`
3. Creates `Course` with `subject`, `code`, `teacher_id`
4. For each schedule, validates hours and creates `CourseSchedule`
5. Validates that the teacher has no overlaps
6. Returns Course with eager-loaded schedules included

---

## Migrations

Alembic is wired up under `backend/alembic/` (`alembic.ini`, `alembic/env.py`).
`env.py` imports `app.database.Base` (with `app.models` imported first so all
tables register on it) as the autogenerate target, and resolves the target
database URL from `MIGRATION_DATABASE_URL` (falls back to `DATABASE_URL`) —
for Postgres/Supabase this should be the **direct** connection (port 5432),
not the pooler, since DDL doesn't work reliably through transaction-mode
pooling.

To change the schema in production:

1. Modify models in `app/models/`
2. `cd backend && alembic revision --autogenerate -m "<description>"`
3. Review the generated script by hand (types, nullability, FKs, unique
   constraints — autogenerate is a good first draft, not a guarantee).
   Postgres-specific gotcha: dropping a table backed by a native `Enum`
   column does not drop the associated `CREATE TYPE`; add an explicit
   `sa.Enum(name=...).drop(op.get_bind(), checkfirst=True)` to `downgrade()`
   or a later `upgrade()` recreating that type will fail.
4. `alembic upgrade head` against the target database
5. Add new dependencies with `uv add <pkg>` (updates `pyproject.toml` and `uv.lock`)

Revisions must run on both SQLite and PostgreSQL: `env.py` enables batch
mode on SQLite, and `tests/test_migrations.py` upgrades an empty database to
head and compares it with the models. Local databases (`ENV=local`) are
upgraded at startup (see "Table Creation"); tests (`ENV=test`) use
`create_all`. The Supabase production database was baselined at revision `fbdfc6041a6d` with
`alembic stamp head` on 2026-12-02 (see `docs/DEPLOYMENT.md`, "Production schema and Alembic").
