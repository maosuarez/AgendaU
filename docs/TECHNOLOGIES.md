# Technology Stack

> Reference documentation (libraries and rationale). For system behavior, see
> [`openspec/specs/`](../openspec/specs/).

This document details all technologies, libraries, and tools used across the project.

## Frontend (Next.js)

### Core Frameworks

| Library | Version | Usage |
|---|---|---|
| **Next.js** | 15 | Fullstack framework (App Router, SSR, SSG, assets optimization) |
| **React** | 19 | Declarative component library for UI |
| **TypeScript** | 5 | Static typing (dev-time checking) |
| **Node.js** | 18+ | Runtime for dev server and build |

### UI and Styling

| Library | Usage |
|---|---|
| **Tailwind CSS** | Utility-first CSS framework (responsive, composable) |
| **shadcn/ui** | Accessible reusable components (Radix UI + Tailwind) |
| **Radix UI** | Unstyled UI primitives (WCAG accessibility) |
| **Lucide React** | Lightweight SVG iconography (imported as components) |
| **next-themes** | Theme management (SSR-compatible light/dark mode) |
| **tailwindcss-animate** | Tailwind plugin for CSS animations |

### Forms and Validation

| Library | Usage |
|---|---|
| **React Hook Form** | Performant form management (minimizes re-renders) |
| **Zod** | TypeScript-first schema validation |
| **@hookform/resolvers** | Zod integration with React Hook Form |

### Utilities

| Library | Usage |
|---|---|
| **clsx** | Conditional construction of CSS class strings |
| **tailwind-merge** | Conflict resolution for Tailwind classes |
| **date-fns** | Date manipulation and formatting |
| **Recharts** | Data visualization (interactive charts) |

### Development Tools

| Tool | Usage |
|---|---|
| **ESLint** | Code linting (detects problems and enforces styles) |
| **npm** | Dependency manager and scripts runner |

---

## Backend (FastAPI)

### Core Frameworks

| Library | Usage |
|---|---|
| **FastAPI** | Async web framework for REST APIs (auto OpenAPI docs) |
| **Python** | 3.12 (pinned in `backend/.python-version`; Vercel supports 3.12+) |
| **Uvicorn** | ASGI server (development and production server) |
| **uv** | Python version, virtualenv, and dependency manager (`pyproject.toml` + `uv.lock`); also the installer Vercel, Docker, and CI use |

### Database

| Library | Usage |
|---|---|
| **SQLAlchemy** | SQL ORM (maps models to tables, type-safe queries) |
| **psycopg 3** (`psycopg[binary]`) | PostgreSQL driver (Supabase in production, Postgres container in local Docker) |
| **sqlite3** | SQLite driver (included in Python stdlib; tests and `uvicorn` without Docker) |
| **Alembic** | Schema migrations for the Supabase production database |

### Validation

| Library | Usage |
|---|---|
| **Pydantic** | Data validation and serialization (type-safe) |
| **python-multipart** | Form data parsing (OAuth2 password flow) |

### Security and Authentication

| Library | Usage |
|---|---|
| **python-jose** | JWT creation and verification |
| **passlib[bcrypt]** | Password hashing (bcrypt algorithm) |
| **PyJWT** | Alternative to python-jose (JWT validation) |

### Computation

| Library | Usage |
|---|---|

### Testing

| Library | Usage |
|---|---|
| **pytest** | Testing framework (fixtures, assertions, plugins) |
| **pytest-cov** | Coverage reports (% of tested lines) |
| **httpx** | Async HTTP client (endpoint testing) |

### Utilities

| Library | Usage |
|---|---|
| **python-dotenv** | Loads environment variables from `.env` |
| **slugify** | String normalization (slugs, URLs) |

---

## Infrastructure

### Local Development

| Tool | Version | Usage |
|---|---|---|
| **Docker** | 20+ | Containerization (service isolation) |
| **Docker Compose** | 2+ | Local stack: frontend + backend + `postgres:17-alpine`, zero-config (no `.env`) |

### Production

| Service | Usage |
|---|---|
| **Vercel** | Hosting: frontend and backend as two services (`vercel.json`); the backend runs as a serverless FastAPI function under `/backend` |
| **Supabase** | Managed PostgreSQL, reached through the Supavisor transaction pooler (port 6543); SSL by default, no custom CA |

### Versioning

| Tool | Usage |
|---|---|
| **Git** | Distributed version control |
| **GitHub** | Remote repository; GitHub Actions (`.github/workflows/tests.yml`) runs backend tests and frontend lint |

---

## Configuration and Structure

### Frontend

```
frontend/
├── next.config.ts          # Next.js configuration (rewrites, redirects)
├── tsconfig.json           # TypeScript configuration
├── tailwind.config.ts      # Tailwind CSS configuration
├── postcss.config.js       # PostCSS processing
├── package.json            # npm dependencies
└── .env.local              # Local environment variables
```

### Backend

```
backend/
├── app/
│   ├── models/             # SQLAlchemy models
│   ├── schemas/            # Pydantic schemas
│   ├── routers/            # FastAPI endpoints
│   ├── auth.py             # JWT, auth dependencies
│   ├── database.py         # Engine selection (SQLite / Postgres)
│   ├── config.py           # Settings, environment variables
│   └── main.py             # FastAPI application, auth-mode guard, local seeding
├── alembic/                # Migrations for the Supabase production schema
├── scripts/                # One-off scripts (legacy MySQL -> Supabase ETL)
├── tests/                  # Test suite
├── entrypoint.sh           # Docker entrypoint (create_all, then uvicorn)
├── pyproject.toml          # Direct dependencies (uv)
├── uv.lock                 # Locked dependency versions (uv)
└── .python-version         # Python 3.12 for uv (matches Vercel)
```

---

## Critical Environment Variables

### Frontend (build-time)

```bash
NEXT_PUBLIC_API_URL=                       # Empty = use the /backend proxy (Docker and Vercel)
```

**Note**: `NEXT_PUBLIC_*` is compiled into the JavaScript bundle. The client browser uses it directly. Do not use Docker service names.

### Backend (runtime)

```bash
ENV=local                              # local | test | production
DB_ENGINE=sqlite                       # sqlite (default) | postgres
SQLITE_PATH=./data/dev.db              # Path to SQLite file
DATABASE_URL=                          # Postgres URL when DB_ENGINE=postgres (Supabase pooler in prod)
MIGRATION_DATABASE_URL=                # Direct/session Postgres URL, only for Alembic
AUTH_DISABLED=                         # "true" only for local Docker no-auth mode; never in prod
SECRET_KEY=your-secret-key-here        # JWT signing (required in prod)
ALGORITHM=HS256                        # JWT algorithm
FRONTEND_URL=http://localhost:3000     # CORS origin
```

---

## Technology Decisions

### Why Next.js (Frontend)

- **App Router**: Directory-based routing, clear composition
- **Built-in TypeScript**: Type safety without extra setup
- **Tailwind + shadcn**: Accessible, maintainable components
- **Optimized Build**: Automatic code splitting, tree-shaking

### Why FastAPI (Backend)

- **Performance**: Async first, superior compared to Flask/Django
- **Auto-generated OpenAPI**: Interactive documentation at `/docs`
- **Pydantic Validation**: Type hints = automatic schemas
- **Modern**: Python 3.12, native async/await

### Why SQLAlchemy

- **Type-safe ORM**: Compile-time query validation (with mypy)
- **Multi-DB**: Same models run on SQLite (tests, bare `uvicorn`) and PostgreSQL (local Docker, Supabase)
- **Automatic Relationships**: Eager loading, controlled lazy loading

### Why Plain-Python Intervals for Schedules (no NumPy)

- **Correctness**: Real offerings have half hours, evenings, Sundays and blocks that meet only part of the term; a 12×6 hour grid could not represent them
- **Speed**: A 5-minute weekly bitmask (a Python int) rejects most pairs before the exact interval/date check; the 8 subjects with the most groups of the real 2027-1 offering generate in ~15 ms (worst measured case 62 ms)
- **Simplicity**: One dependency less; the engine (`app/scheduling/`) is pure and unit-tested

### Why JWT in localStorage

- **Simplicity**: No session server needed
- **Stateless**: Scales horizontally
- **XSS Awareness**: Cannot use httpOnly in pure SPA (known trade-off)

---

## Alternatives Considered

### Frontend

| Alternative | Why Not |
|---|---|
| **Gatsby** | Overkill for SPA; Next.js App Router is more flexible |
| **Nuxt (Vue)** | Next.js has better ecosystem and TypeScript support |
| **Svelte** | Smaller community; TypeScript less integrated |
| **Material-UI** | Less customizable; shadcn/ui fits better with Tailwind |

### Backend

| Alternative | Why Not |
|---|---|
| **Django** | Heavier weight; FastAPI is sufficient for this use case |
| **Flask** | No native validation; Pydantic in FastAPI is superior |
| **Starlette** | Powers FastAPI under the hood, but lacks high-level helpers |

### Database

| Alternative | Why Not |
|---|---|
| **MySQL** | Used in production until 2026 (Azure). Replaced by Supabase Postgres because Vercel's serverless functions need a database with a serverless-friendly pooler |
| **MongoDB** | Complex relationships; SQL is a better fit |
| **Prisma ORM** | TypeScript/Node; backend is Python |

---

## Technical Roadmap

### Future Improvements

1. **Frontend Testing**: Add Jest + React Testing Library
2. **Rate Limiting**: Add middleware in FastAPI
3. **Caching**: Redis for frequent searches
4. **Monitoring**: Sentry for production errors
5. **Centralized Logging**: Vercel log drains or a hosted log service

### Pending Decisions

- WebSockets for real-time collaboration
- Schedule algorithm: further optimization (nearest neighbor, genetic algorithm)
- PDF export in addition to Excel
