# Architecture — University Schedule Generator

> Reference documentation (structure and patterns). For required system behavior
> (what each capability must do), see [`openspec/specs/`](../openspec/specs/) —
> that is the source of truth.

## Overview

The project is a monorepo with two decoupled services communicating via HTTP/REST:
- **Frontend**: Next.js on port 3000 (client browser)
- **Backend**: FastAPI on port 8000 (REST API)

Both can be developed, tested, and deployed independently.

## Directory Structure

```
creacion-horarios/
│
├── frontend/                       # Next.js 15 App Router
│   ├── src/
│   │   ├── app/                    # Routes (App Router) and global layouts
│   │   │   ├── layout.tsx          # Root layout (html, body, Providers)
│   │   │   ├── page.tsx            # Home: landing + schedule generator
│   │   │   ├── (auth)/             # Authentication routes (no special layout)
│   │   │   │   ├── login/page.tsx
│   │   │   │   └── signup/page.tsx
│   │   │   ├── courses/            # Course CRUD (creator-only)
│   │   │   │   └── page.tsx
│   │   │   ├── profile/            # User profile (protected)
│   │   │   │   └── page.tsx
│   │   │   ├── settings/           # Appearance settings
│   │   │   │   └── page.tsx
│   │   │   ├── auth-context.tsx    # Context: authentication
│   │   │   ├── settings-context.tsx # Context: theme, colors, accessibility
│   │   │   ├── globals.css         # Global styles + CSS custom props
│   │   │   └── providers.tsx       # Wraps app with Providers
│   │   │
│   │   ├── components/
│   │   │   ├── ui/                 # shadcn/ui primitives (Button, Card, Input, etc.)
│   │   │   ├── schedule-generator.tsx   # Orchestrates search + selection + generation
│   │   │   ├── schedule-display.tsx     # Week from exact blocks (grid fallback) + pagination
│   │   │   ├── course-form.tsx          # Course CRUD form
│   │   │   ├── subject-search.tsx       # Typeahead subject search
│   │   │   ├── navbar.tsx               # Navigation bar
│   │   │   ├── protected-route.tsx      # HOC for authenticated routes
│   │   │   └── ...                      # Other reusable components
│   │   │
│   │   ├── lib/
│   │   │   ├── api-client.ts       # Centralized HTTP client, getApiUrl()
│   │   │   ├── utils.ts            # Utilities (cn, formatting, etc.)
│   │   │   └── ...
│   │   │
│   │   ├── types/
│   │   │   ├── settings.ts         # Types for theme/colors/accessibility
│   │   │   └── ...
│   │   │
│   │   └── config/
│   │       └── color-schemes.ts    # Available color schemes
│   │
│   ├── public/                     # Static assets
│   ├── package.json                # Dependencies, scripts (dev, build, lint)
│   ├── tsconfig.json               # TypeScript configuration
│   ├── next.config.ts              # Next.js configuration
│   └── tailwind.config.ts          # Tailwind CSS configuration
│
├── backend/                        # FastAPI Python
│   ├── app/
│   │   ├── models/                 # SQLAlchemy ORM
│   │   │   ├── __init__.py
│   │   │   ├── profile.py          # Profile, UserRole enum
│   │   │   ├── course.py           # Course, Teacher, CourseSchedule
│   │   │   ├── comment.py          # Comment
│   │   │   └── base.py             # Declarative base, audit mixins
│   │   │
│   │   ├── schemas/                # Pydantic request/response
│   │   │   ├── __init__.py
│   │   │   ├── auth.py             # SignupRequest, LoginRequest, ProfileResponse
│   │   │   ├── course.py           # CourseCreate, CourseUpdate, CourseResponse
│   │   │   ├── schedule.py         # ScheduleRequest, ScheduleResponse
│   │   │   ├── comment.py          # CommentCreate, CommentResponse
│   │   │   └── ...
│   │   │
│   │   ├── routers/                # Endpoints (business logic here)
│   │   │   ├── __init__.py
│   │   │   ├── auth.py             # /auth (signup, login, profile CRUD)
│   │   │   ├── courses.py          # /courses (CRUD, search, filters)
│   │   │   ├── schedule.py         # /generate-schedules (algorithm)
│   │   │   ├── comment.py          # /comments (CRUD)
│   │   │   └── health.py           # /health, /health-db
│   │   │
│   │   ├── auth.py                 # JWT (create, verify), dependencies
│   │   ├── database.py             # Engine selection (SQLite/Postgres), SessionLocal, get_db
│   │   ├── cli.py                  # Operator CLI: create-admin, reset-password
│   │   ├── catalog_snapshot.py     # Catalog snapshot format + validation
│   │   ├── catalog_publish.py      # Operator CLI: validate / publish / runs / revert
│   │   ├── main.py                 # FastAPI app, CORS, lifespan (create tables)
│   │   └── exceptions.py           # Custom exceptions
│   │
│   ├── tests/
│   │   ├── conftest.py             # Common fixtures (TestingSessionLocal)
│   │   ├── test_database.py        # Configures ENV=test, override get_db
│   │   ├── test_auth.py
│   │   ├── test_courses.py
│   │   ├── test_schedule.py
│   │   └── ...
│   │
│   ├── pyproject.toml / uv.lock    # Dependencies managed with uv (fastapi, sqlalchemy, pydantic)
│   ├── pytest.ini                  # pytest configuration
│   └── .env.example                # Environment variables (template)
│
├── docker-compose.yml              # Local stack: frontend + backend + Postgres (no .env, no-auth by default)
├── docker-compose.dev.yml          # Dev override: hot-reload on the same Postgres stack
├── vercel.json                     # Production: frontend + backend services on Vercel (DB on Supabase)
├── Dockerfile (frontend)           # Next.js build
├── Dockerfile (backend)            # FastAPI build
├── AGENTS.md                       # Project instructions (canonical source)
├── CLAUDE.md                       # Reference to AGENTS.md for Claude Code
├── openspec/
│   └── specs/                      # Required behavior per capability (source of truth)
└── docs/                           # Reference documentation (this directory)
    ├── ARCHITECTURE.md             # This file
    ├── DATABASE.md                 # Models and schema
    ├── TECHNOLOGIES.md             # Detailed technology stack
    └── DEPLOYMENT.md               # Local and production deployment
```

## Data Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                        FRONTEND (Next.js)                        │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  SubjectSearch (GET /courses/search/subjects?query=)             │
│        ↓                                                          │
│  ScheduleGenerator (selects subjects, teachers, freetime)        │
│        ↓                                                          │
│  POST /generate-schedules {preferences, freetime}                │
│        ↓                ↑                                         │
│  ScheduleDisplay        └─ JSON: [ScheduleResponse...]          │
│        └→ exportToExcel()  (weekly grid, courses, labels)       │
│                                                                   │
│  [Protected Routes via ProtectedRoute HOC]                      │
│  ├─ LoginPage (POST /auth/login)                               │
│  ├─ SignupPage (POST /auth/signup)                             │
│  ├─ ProfilePage (GET/PUT/DELETE /auth/profile)                 │
│  ├─ CoursesPage (GET/POST/PUT/DELETE /courses)                 │
│  └─ SettingsPage (local storage + CSS custom props)            │
│                                                                   │
└──────────────── NEXT_PUBLIC_API_URL (build-time) ──────────────┘
                            ↓ HTTP REST
┌─────────────────────────────────────────────────────────────────┐
│                      BACKEND (FastAPI)                           │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  /auth          ← signup, login, profile CRUD                   │
│  /courses       ← CRUD, search/subjects, search/codes, search/  │
│  /comments      ← CRUD                                          │
│  /generate-schedules ← interval engine (conflict-free combos)   │
│  /catalog/fit   ← fit verdicts against "My week" (same engine)  │
│  /subjects      ← detail, curation, topic search, suggestions   │
│  /areas         ← areas of the term with subject counts         │
│  /programs      ← elective lists per program (creator import)   │
│  /electives     ← stateless recommendations and combinations    │
│  /curricula     ← study plans per program and version           │
│  /me/curriculum ← the user's chosen plan and passed items       │
│  /health        ← Health check                                  │
│                                                                   │
│  Routers (Business Logic)                                       │
│        ↓                                                          │
│  SQLAlchemy ORM ← Models (Profile, Course, Teacher, etc.)      │
│        ↓                                                          │
│  Database (SQLite tests / Postgres: Docker local, Supabase prod)│
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
```

## Layer Responsibilities

### Frontend (Next.js)

| Layer | File(s) | Responsibility |
|---|---|---|
| **Routing** | `src/app/layout.tsx`, `page.tsx`, `[slug]/` | Define routes, layouts, pages |
| **Pages** | `src/app/{courses,profile,settings}/page.tsx` | Page components (entry points) |
| **Features** | `src/components/schedule-*.tsx`, `course-form.tsx` | UI business logic (generation, CRUD) |
| **UI Primitives** | `src/components/ui/` | Reusable base components (shadcn) |
| **Navigation** | `src/components/navbar.tsx` | Navigation, route links |
| **Auth** | `src/app/auth-context.tsx`, `protected-route.tsx` | Authentication, route protection |
| **Settings** | `src/app/settings-context.tsx`, `src/app/globals.css` | Theme, colors, accessibility (CSS vars) |
| **HTTP Client** | `src/lib/api-client.ts` | Centralization of URLs and API requests |
| **Utils** | `src/lib/utils.ts`, `src/types/` | Helpers, types |

### Backend (FastAPI)

| Layer | File(s) | Responsibility |
|---|---|---|
| **Routes** | `app/routers/{auth,courses,comment,schedule,fit,subjects,programs,electives,...}.py` | HTTP endpoints, request validation |
| **Business Logic** | `routers/*.py` | Workflow implementation (CRUD, algorithm) |
| **Data Models** | `app/models/*.py` | SQLAlchemy ORM, table definitions |
| **Schemas** | `app/schemas/*.py` | Pydantic validation and serialization |
| **Auth** | `app/auth.py` | JWT (create, verify), FastAPI dependencies |
| **Database** | `app/database.py` | Engine selection, SessionLocal, `get_db()` |
| **Operator CLI** | `app/cli.py` | `python -m app.cli create-admin / reset-password` (admin bootstrap, password reset) |
| **Main** | `app/main.py` | FastAPI app initialization, CORS, lifespan |

## Key Patterns

### Frontend

1. **Client Components Only** — Everything is `"use client"`. There are no Server Components with data fetching.
2. **Context API** — `AuthContext` and `SettingsContext` persist in localStorage.
3. **Centralized API Client** — `getApiUrl(endpoint)` constructs URLs with `NEXT_PUBLIC_API_URL` injected at build time.
4. **Protected Routes** — `<ProtectedRoute>` HOC redirects to `/login` if there is no token.
5. **Manual JWT Headers** — Every fetch manually attaches `Authorization: Bearer <token>` (no interceptor).

### Backend

1. **Dependency Injection** — FastAPI `Depends()` for auth (`get_current_user`, `get_current_creator`), DB (`get_db`).
2. **ORM + Schemas** — Separation between SQLAlchemy models (DB) and Pydantic schemas (API contracts).
3. **Router-Based Organization** — Each resource in its own router, imported in `main.py`.
4. **Eager Loading** — Relationships are loaded with `selectinload()` in queries to avoid N+1 issues.
5. **Validation in Schemas** — Pydantic `Field()` and custom validators, not in models.

## Key Architectural Decisions

### 1. Frontend-Backend Separation
**Why**: Allows independent development, horizontal scaling, UI changes without touching business logic.

### 2. Monorepo vs. Multi-Repo
**Why monorepo**: Makes it easier to share types (even if not currently done), coordinate API changes, integrated testing. Simplified with Docker Compose.

### 3. JWT in localStorage (Frontend)
**Why**: Simplicity, no session backend. Requires care with XSS (httpOnly does not apply to a pure SPA).

### 4. SQLite for Tests, Postgres Everywhere Else
**Why**: Tests use in-memory SQLite for speed and isolation. Local Docker runs the same Postgres engine as production (Supabase), so behavior such as `ILIKE` and enums matches. Production moved from Azure MySQL to Supabase because Vercel's serverless functions need a pooler-friendly managed database (`NullPool` in the app, Supavisor transaction pooler underneath).

### 4b. Two Run Modes (Local Docker vs Hosted)
**Why**: Trying the schedule generator locally should need no configuration. `docker compose up --build` starts with `AUTH_DISABLED=true`, where every request acts as one local creator. With `AUTH_DISABLED=false` and `ENV=local`, an empty DB gets `admin` / `admin` with a forced password change on first login. A startup guard refuses no-auth mode outside `ENV=local` or against Supabase, so the hosted deployment cannot run without auth.

### 5. Dated Time Intervals for Schedules
**Why**: The offering has half hours, evening and Sunday classes, blocks that meet only part of the term and groups with several components (LEC + LAB). Meetings are compared as intervals (weekday, `[start, end)` minutes, date range) in a pure module, `app/scheduling/`, with a 5-minute weekly bitmask as a quick rejection. The response keeps the weekly grid for display and for schedules saved before exact `blocks` existed.

### 5b. Fit Verdicts Server-Side, Selection on the Device
**Why**: "Does this fit my week?" must give the generator's answer, so it reuses `app/scheduling/` (`fit.py`) instead of repeating the rules in TypeScript. `POST /catalog/fit` (authenticated) receives the student's "My week" (at most 20 selected group codes plus blocked free time) and either up to 50 `subject_ids` or the listing filter `q` with pagination; it answers `fits` / `conflicts` (naming the selected group or the blocked time and the times) / `pending` per group and per subject. A subject fits only when one group of each component fits; its own selected groups count as replaceable. With `only_fitting` the term is evaluated in full and filtered before paginating, so pages stay full. The term's groups and meetings are cached per process and reloaded when a fingerprint of the term's catalog changes or after 5 minutes (a synthetic full term of 3,049 groups: ~0.45 s cold, ~50 ms warm).
"My week" lives in `localStorage` per term (`src/lib/my-week.ts`), never on the server: the catalog adds/removes groups and shows verdicts and the "Only what fits my week" switch; the generator shares its free time and sends the groups as fixed codes, so every result contains them.

### 5c. Catalog Import From a Snapshot File
**Why**: The platform must work for any university, so it does not scrape any registrar. Each installation produces a snapshot JSON of its offering however it can (an export, a converted spreadsheet, a script of its own kept outside the repository) and publishes it. `backend/app/catalog_snapshot.py` defines and validates the format; `python -m app.catalog_publish` publishes it with the backend's models: diff by `(term, class number)`, explicit typed confirmation (a second one when more than 20 % of active groups would disappear), one transaction, ids kept, missing groups inactivated, a `catalog_publications` record that makes `revert` possible. Manual entry (`POST /courses`, bulk) keeps working alongside.

### 5d. Subject Metadata With Provenance
**Why**: Credits, descriptions, attributes and prerequisites are what students judge subjects by, and they come from different hands. The snapshot may carry them (optional `subjects` section; a field left out keeps the stored value), creators curate descriptions and keywords in the app, and an offline suggestion file may propose keywords. Each curated value records its source (`catalog`, `manual`, `suggested`) and publications never overwrite `manual`. Prerequisites are stored as published and shown as information only; links to other subjects come from explicit codes or a unique name match ignoring case and accents, otherwise only the text is shown (`app/subject_details.py`). Openspec change `add-course-metadata`.

### 5e. Topic Search In Process
**Why**: Students look for themes ("data", "environment"), not exact names. `app/subject_search.py` folds each term's offered subjects (name, keywords, area, attributes, description) into an in-memory index, requires every query word (stop words ignored; words of 4+ letters match as prefixes) and ranks name > keyword > area/attribute > description, returning where each result matched. Running in Python keeps SQLite and PostgreSQL identical without `unaccent`/`pg_trgm`; a synthetic term of 1,500 subjects searches in ~11 ms warm. The index is rebuilt when the term's catalog fingerprint, the latest publication or the keyword table changes, on curation in the same process, or after 60 s. `POST /catalog/fit` accepts the same filter to rank, filter by fit and then paginate. Revisit PostgreSQL full-text search if warm latency passes 300 ms. Openspec change `add-topic-search`.

### 5f. Elective Recommendations Without Student Data
**Why**: Recommending electives needs a student's program and history, which the platform must not keep. Program elective lists are curated catalog data imported by creators from a generic file (`PUT /programs/{code}`); the student's program, passed subjects (codes only, never grades), missing credits and interests live in `localStorage` (`src/lib/electives.ts`) and travel only in the body of `POST /electives/recommend` / `combinations`, which neither store nor log them. Candidates are filtered by list, fit (same engine), passed and selected subjects; ranking is explainable (interests, extra days on campus, credit fit). Combinations search conflict-free sets within target..target+2 credits with fixed caps (30 candidates, 4 subjects, 10 proposals, 2 s). Without a list the search is open and labelled as not verified. Openspec change `add-elective-explorer`.

### 5g. Versioned Study Plans
**Why**: Students follow the plan in force when they enrolled, so a program has several plans (e.g. 2024-1 and 2025-1) that differ in subjects, credits and prerequisites. Plans live in `curricula` → `curriculum_semesters` (credit limit: the most credits combinable in the semester) → `curriculum_items` (kind subject/elective/emphasis, own credits), separate from the elective lists of `programs`. `app/curricula.py::import_curriculum` is shared by `PUT /curricula/{program_code}/{version}` and `python -m app.curriculum_import validate|import`: structural errors (repeated semester, items over the limit, prerequisite names that match nothing, several items or a later semester) reject the file, while catalog gaps are only reported. Prerequisites are written by name in the file and stored as item ids (JSON) because they are only read and replaced with their plan. Catalog matching (code, or a name exactly one subject has) is a snapshot taken at import; re-import after the catalog changes. The plan tables hold no student data; a user's chosen plan and passed items live in `profile_curricula` (below). Openspec change `add-curricula`.

**Study plan on the profile**: a user's chosen plan and passed items are stored on the server (`profile_curricula`, `GET/PUT/DELETE /me/curriculum`) so they follow the account across devices, and are shown in the Profile page's Study plan tab. The plan is referenced by program code + version and passed items by item key (catalog code, else semester + folded name + occurrence, computed by `app/curricula.py::item_keys`), so marks survive re-imports and carry over between versions of a program. The elective explorer adds the plan's passed catalog codes to the ones kept on the device. Openspec change `add-profile-curriculum`.

**Plan editor and passed subjects outside the plan**: creators edit plans at `/admin/study-plans`; the page builds the same file the import takes and saves with `PUT /curricula/{program_code}/{version}`, so there is a single validation path (references are local ids in the editor and become names on save). A student can record passed subjects that the plan does not list (`profile_curricula.extra_subjects`), optionally filling an elective/emphasis slot. `POST /electives/*` reads the user's saved plan on the server and treats its passed catalog codes and extra subjects as passed; Explore strikes them through in the subject list. `ElectiveRequest.only_fitting=false` also lists clashing/unscheduled electives after the fitting ones (with `verdict`); credit bundles stay fit-only. Openspec change `study-plan-admin-and-passed-subjects`.

### 6. Roles in Profile (creator|viewer)
**Why**: Simple permission control; creators write the catalog, viewers consume it.

## Frontend-Backend Integration

### Typical Flow: Generate Schedules

```
1. User searches for subjects on Home
   Frontend: GET /courses/search/subjects?query=Calc
   Backend: SELECT DISTINCT subject FROM courses WHERE subject ILIKE '%Calc%' → Returns {subject, count}

2. User selects: Calculus I + freetime (lunch 12-14)
   Frontend: POST /generate-schedules with JSON {preferences: {...}, freetime: {...}}
   
3. Backend receives:
   a) Parses preferences → Filters courses by teacher/code (UNION logic)
   b) Generates all course combinations
   c) Builds one option per subject (one group per component) and combines them, rejecting interval conflicts
   d) Returns list of ScheduleResponse (valid only)

4. Frontend renders ScheduleDisplay from `blocks` (exact times, dates, notices), allows pagination and Excel export
```

### Authentication: JWT Flow

```
1. POST /auth/signup {name, email, password, role}
   Backend validates → Creates Profile → Returns profile (NO token)
   
2. POST /auth/login {username (email), password}  [OAuth2 password flow]
   Backend validates → Returns {access_token, token_type: "bearer"}
   Frontend stores in localStorage["authToken"]
   
3. Protected request: GET /auth/profile
   Frontend attaches: Authorization: Bearer <token>
   Backend verifies JWT (HS256, SECRET_KEY) → Returns profile with audit fields
   
4. If token is invalid/expired:
   Backend returns 401
   Frontend clears localStorage, redirects to /login
```

## How Changes Impact Both Sides

| Change | Frontend Impact | Backend Impact |
|---|---|---|
| New endpoint `/courses/{id}/reviews` | `api-client.ts`: add request | New router + schema |
| New field in Course (difficulty) | Update types/schemas | DB migration, Pydantic validation |
| Change to conflict algorithm | Potentially format change in `schedule_matrix` / `blocks` | Update `app/scheduling/` and its tests |
| New role (moderator) | Conditional UI based on role | New dependency in routers |

## Testing

### Frontend
- No tests currently configured.
- Components are functional (without complex logic), focus on manual testing.

### Backend
- `tests/` with fixtures in `conftest.py`
- `test_database.py` must be imported first → sets `ENV=test` and injects SQLite in-memory
- All fixtures use `TestingSessionLocal` from that module
- Run: `pytest -vv --cov=app`
