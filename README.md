<div align="center">

# AgendaU

**Generate all your possible schedules in seconds, not in spreadsheets.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Tests](https://github.com/maosuarez/AgendaU/actions/workflows/tests.yml/badge.svg)](https://github.com/maosuarez/AgendaU/actions/workflows/tests.yml)
[![Next.js](https://img.shields.io/badge/frontend-Next.js%2015-black)](./frontend)
[![FastAPI](https://img.shields.io/badge/backend-FastAPI-009688)](./backend)

[Quick start](#quick-start) · [Documentation](#documentation) · [Contributing](./CONTRIBUTING.md) · [License](./LICENSE)

</div>

---

## What is AgendaU

Every semester, a university student faces the same puzzle:
dozens of courses, each with multiple sections, professors, and schedules —
and you have to assemble a conflict-free combination that fits into the week.
Doing it by hand, course by course, is slow and easily ruined by a single
overlooked schedule clash.

**AgendaU solves that problem for you.** You choose the courses you need,
optionally filter by professor or section, mark the time blocks
you want to keep free, and AgendaU shows you **all possible conflict-free
schedule combinations** — ready to compare and export to Excel.

- 🎓 **For students**: search courses, generate and save your favorite combinations, share them, leave comments about professors/courses.
- 🗂️ **For catalog administrators**: load and maintain courses, sections, and schedules — one by one or in bulk (mass import).

## Why AgendaU

| | |
|---|---|
| ⚡ **All combinations, not just one** | Instead of building a schedule through trial and error, see every possible valid combination at once. |
| 🚫 **Zero conflicts** | The algorithm automatically discards any combination with overlapping schedules. |
| 🕒 **Respects your free time** | Block the time slots you want to keep open (lunch, work, other activities), and those hours are excluded from the calculation. |
| 💾 **Save and share** | Save your favorite schedules and share them with other users. |
| 📊 **Export to Excel** | Take your final schedule out of the app in one click. |

## Quick start

With Docker (recommended — no need to install Node or Python, and no `.env` to fill in):

```bash
git clone https://github.com/maosuarez/AgendaU.git
cd AgendaU
docker compose up --build
```

Open http://localhost:3000. Docker creates and manages its own Postgres
database, and the app opens straight to the dashboard with **no signup or
login** (local no-auth mode), so you can load courses and generate schedules
right away.

Want to try the real login flow locally? Run
`AUTH_DISABLED=false docker compose up --build` and sign in with
**`admin` / `admin`**. You will be asked to choose a new password on the first
login.

Only port 3000 is published: the browser reaches the API through the
frontend's `/backend` proxy. For the interactive API docs, run the backend
without Docker (`uvicorn`, see below) and open http://localhost:8000/docs.

> **Not for a shared network or a server.** No-login mode gives anyone who can reach
> port 3000 full creator access. To use real login, or to run AgendaU on your own
> server, read **[docs/SELF_HOSTING.md](./docs/SELF_HOSTING.md)** first: it covers the
> modes, every environment variable, HTTPS, backups, and troubleshooting.

Running without Docker: [AGENTS.md](./AGENTS.md). Hosted deployment (Vercel + Supabase):
[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).

## Tech stack

| | |
|---|---|
| **Frontend** | Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS · shadcn/ui |
| **Backend** | FastAPI · Python 3.12 · SQLAlchemy · Pydantic · NumPy (schedule generation engine) |
| **Database** | PostgreSQL: Supabase (production) · Docker container (local) · SQLite in-memory (tests) |
| **Infrastructure** | Vercel (production) · Docker Compose (local, zero-config) |

Full details and stack decisions in [docs/TECHNOLOGIES.md](./docs/TECHNOLOGIES.md).

## Documentation

AgendaU documents **system behavior** (what it must do) separately
from **technical reference** (how it is built):

| Source | Content |
|---|---|
| [**AGENTS.md**](./AGENTS.md) | Starting point: project overview, how to run each service, architecture, conventions. |
| [**openspec/specs/**](./openspec/specs/) | Source of truth for behavior: what each capability must do (auth, courses, schedule generation, saved/shared schedules, comments), as requirements + scenarios. |
| [**docs/**](./docs/) | Technical reference: [self-hosting guide](./docs/SELF_HOSTING.md), [architecture](./docs/ARCHITECTURE.md), [database schema](./docs/DATABASE.md), [technology stack](./docs/TECHNOLOGIES.md), [deployment](./docs/DEPLOYMENT.md). |

This project uses [OpenSpec](https://github.com/Fission-AI/OpenSpec): any
behavior change is proposed as a *change* (`openspec/changes/`)
before implementation, and the corresponding spec is updated upon archiving.

## Project structure

```
AgendaU/
├── frontend/          # Next.js 15 — web interface (port 3000)
├── backend/           # FastAPI — REST API + generation algorithm (port 8000)
├── openspec/          # Specs per capability + change proposals (behavior source of truth)
├── docs/              # Technical reference documentation
├── AGENTS.md          # Project instructions (starting point)
└── docker-compose*.yml
```

## Contributing

Contributions are welcome — from reporting a bug to proposing a
new feature. Read [CONTRIBUTING.md](./CONTRIBUTING.md) for the workflow,
and the [Code of Conduct](./CODE_OF_CONDUCT.md) governing the community.

Found a security vulnerability? Report it privately following
[SECURITY.md](./SECURITY.md) — do not open a public issue.

## License

[MIT](./LICENSE) — use, modify, and distribute freely.
