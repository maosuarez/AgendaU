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
| **Python** | 3.11+ (language, async/await, type hints) |
| **Uvicorn** | ASGI server (development and production server) |

### Database

| Library | Usage |
|---|---|
| **SQLAlchemy** | SQL ORM (maps models to tables, type-safe queries) |
| **PyMySQL** | Pure Python MySQL driver (mysqlclient alternative) |
| **sqlite3** | SQLite driver (included in Python stdlib) |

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
| **numpy** | Multidimensional arrays (12×6 matrices for schedules) |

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
| **Docker Compose** | 2+ | Service orchestration (frontend + backend + DB) |

### Production

| Service | Usage |
|---|---|
| **Azure App Service** | Application hosting (frontend + backend) |
| **Azure Database for MySQL** | Fully managed MySQL database |
| **SSL/TLS** | Baltimore Cyber Trust certificate (Azure CA) |

### Versioning

| Tool | Usage |
|---|---|
| **Git** | Distributed version control |
| **GitHub** | Remote repository and CI/CD (when configured) |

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
│   ├── database.py         # DB configuration (SQLite/MySQL)
│   ├── config.py           # Settings, environment variables
│   ├── main.py             # FastAPI application
│   └── exceptions.py       # Custom exceptions
├── tests/                  # Test suite
├── requirements.txt        # pip dependencies
├── pytest.ini              # pytest configuration
└── .env.example            # Environment variables template
```

---

## Critical Environment Variables

### Frontend (build-time)

```bash
NEXT_PUBLIC_API_URL=http://localhost:8000  # Backend URL (inlined into JS)
```

**Note**: `NEXT_PUBLIC_*` is compiled into the JavaScript bundle. The client browser uses it directly. Do not use Docker service names.

### Backend (runtime)

```bash
ENV=local                              # local | test | production
DB_ENGINE=sqlite                       # sqlite | mysql
SQLITE_PATH=./data/dev.db              # Path to SQLite file
DB_USER=root                           # MySQL credential
DB_PASS=password                       # MySQL credential
DB_HOST=localhost                      # MySQL host
DB_PORT=3306                           # MySQL port
DB_NAME=schedule_db                    # MySQL DB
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
- **Modern**: Python 3.11+, native async/await

### Why SQLAlchemy

- **Type-safe ORM**: Compile-time query validation (with mypy)
- **Multi-DB**: Same code supports SQLite, MySQL, PostgreSQL
- **Automatic Relationships**: Eager loading, controlled lazy loading

### Why NumPy for Schedules

- **Speed**: Vectorized computation (no Python loops)
- **Clarity**: 12×6 matrix is an intuitive representation
- **Interoperability**: Easy to serialize to JSON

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
| **PostgreSQL** | Overkill; MySQL or SQLite are sufficient |
| **MongoDB** | Complex relationships; SQL is a better fit |
| **Prisma ORM** | TypeScript/Node; backend is Python |

---

## Technical Roadmap

### Future Improvements

1. **Frontend Testing**: Add Jest + React Testing Library
2. **DB Migrations**: Implement Alembic for schema versioning
3. **Rate Limiting**: Add middleware in FastAPI
4. **Caching**: Redis for frequent searches
5. **CI/CD**: GitHub Actions for automated tests
6. **Monitoring**: Sentry for production errors
7. **Centralized Logging**: ELK stack or Azure Monitor

### Pending Decisions

- WebSockets for real-time collaboration
- Schedule algorithm: further optimization (nearest neighbor, genetic algorithm)
- PDF export in addition to Excel
