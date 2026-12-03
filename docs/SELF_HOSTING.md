# Running AgendaU: personal, local, and self-hosted

> Setup guide for running AgendaU yourself. For the hosted Vercel + Supabase
> deployment, see [DEPLOYMENT.md](./DEPLOYMENT.md). For what the system does,
> see [`openspec/specs/`](../openspec/specs/).

This guide covers four ways to run AgendaU, the environment variables each one
uses, and the safety rules that keep an open instance from reaching the
internet by accident.

---

## 1. Choose a mode

| | (a) Local, no login | (b) Local, real login | (c) Self-hosted, real login | (d) Hosted (Vercel + Supabase) |
|---|---|---|---|---|
| **For** | Your own laptop or desktop | Trying signup/login on your machine | Your own server or VPS | The project's production deployment |
| **Start with** | `docker compose up --build` | `AUTH_DISABLED=false docker compose up --build` | `docker compose up -d --build` with a `.env` (see section 4) | See [DEPLOYMENT.md](./DEPLOYMENT.md) |
| **Login** | None. Every request acts as one local creator (`local@agendau.local`). | Required. Empty DB gets `admin` / `admin` (must change password at first login). | Required. Create the owner with `python -m app.cli create-admin` (section 4.4). | Required. |
| **Database** | Postgres 17 container (`pg_data` volume) | Same | Compose `db` container, or your own Postgres via `DATABASE_URL` | Supabase Postgres (pooler, port 6543) |
| **Tables created by** | Backend entrypoint (`create_all`) on each start | Same | Same, for any database. Alembic is only needed for later schema changes (section 6.4). | Alembic (`alembic upgrade head`) |
| **Required variables** | None | None | `ENV=production`, `AUTH_DISABLED=false`, `SECRET_KEY`, `FRONTEND_URL` | Vercel project variables (see DEPLOYMENT.md) |
| **Must have** | Personal machine only | Personal machine only | HTTPS in front of port 3000 | HTTPS (Vercel) |
| **Never** | Expose the port to a network you do not trust | Expose it to the internet | Leave `ENV=local` or set `AUTH_DISABLED=true` | Set `AUTH_DISABLED` |

### Safety rules (apply to every mode)

- **`AUTH_DISABLED=true` disables all login.** The backend refuses to start with it
  unless `ENV=local` and `DATABASE_URL` does not point at Supabase (`backend/app/auth.py`,
  `assert_auth_mode_is_safe`). The guard cannot tell a home machine from a server
  that also uses `ENV=local`, so treat `AUTH_DISABLED=true` as a personal-machine setting only.
- **`AUTH_DISABLED` must never be set in production.** `docker-compose.yml` defaults it to
  `true` and `ENV` to `local`. A server that sets only `ENV=production` refuses to start
  (the safety net works). A server that sets neither starts with **no login at all**,
  because the defaults are `ENV=local` and `AUTH_DISABLED=true`. Compose then publishes the
  port on `127.0.0.1` only, so it is not reachable from the network unless you set
  `FRONTEND_BIND=0.0.0.0`. Always set both anyway.
- **`ENV=local` is not a server setting.** With `ENV=local` and login enabled, the backend
  creates the default account `admin` / `admin` on an empty database (see section 2.2).
  `ENV` also controls CORS (`*` in `local`, one origin otherwise).
  **Always set `ENV=production` on a server.**
- **`SECRET_KEY` is required when login is enabled.** It signs the login tokens. The backend
  refuses to start without one, and outside `ENV=local` it also refuses the public default
  from `docker-compose.yml` (`local-dev-not-secret`) and other placeholders. Section 4.1.

---

## 2. Quick start on your own machine (modes a and b)

### 2.1 No login (mode a)

Requires Docker with Compose v2. No `.env` file is needed.

```bash
git clone https://github.com/maosuarez/AgendaU.git
cd AgendaU
docker compose up --build
```

Open http://localhost:3000. The app opens on the dashboard with no login.

**What "no-auth mode" means.** `AUTH_DISABLED=true` makes every API request
run as one auto-created creator profile, `local@agendau.local` (created on the first
request). Creators can load and edit the course catalog, and all users share
the same account, so saved schedules and comments belong to that one profile.
Password change and account deletion return `400`.
`GET /auth/mode` returns `{"auth_disabled": true}`, and the navbar shows a
"local mode" badge.

**Port exposure.** The frontend port is published on `127.0.0.1` only, so only this
machine can open the app. To open it from another device (a phone on your Wi-Fi), set
`FRONTEND_BIND=0.0.0.0`. This is allowed in no-auth mode on purpose, because AgendaU is
designed for personal use, but understand the consequence: **everyone who can reach the
port acts as the creator** and can edit or delete courses and users. Do it only on a
network you trust (your home Wi-Fi), never on a public or shared network. If other people
share that network, switch to real login first (mode b).

### 2.2 Real login on your machine (mode b)

```bash
AUTH_DISABLED=false docker compose up --build
```

With `ENV=local` (the default), an empty database is seeded with:

- username `admin` (stored as `admin@agendau.local`, role `creator`), password `admin`.

The first login with that password forces a "Set your own password" screen. The new
password must have at least 6 characters, one uppercase letter, and one digit, so the
default password cannot be set again. The seed runs only when the `profiles` table is
empty and never outside `ENV=local`.

To create more accounts, sign up at http://localhost:3000/signup. Every signed-up account
gets the `viewer` role; a creator can change roles on the admin users page.

### 2.3 Where your data lives, and how to back it up or reset it

- Data is in the Docker volume `pg_data`. Compose names it `<project>_pg_data`. The project
  name comes from the folder name, so for a folder named `AgendaU` the volume is `agendau_pg_data`.
  Check the real name with `docker volume ls`.
- The database port is never published to the host. Only the backend can reach it.
- `docker compose down` stops the stack and **keeps** the data.
- `docker compose down -v` stops the stack and **deletes all data**. Use it to reset.

Back up (writes a dump that can recreate the schema and data):

```bash
docker compose exec -T db pg_dump -U agendau --clean --if-exists agendau > backup.sql
```

Restore into a running stack:

```bash
docker compose exec -T db psql -U agendau agendau < backup.sql
```

Keep `backup.sql` out of git: it contains user emails and password hashes.

---

## 3. Environment variable reference

### 3.1 How variables reach each service

- **Compose substitution.** `docker-compose.yml` reads `${VAR}` values from a `.env`
  file next to it, or from your shell. Every variable with `${VAR:-default}` has a default,
  so no `.env` is required. You can also pass an explicit file with `--env-file <path>`.
- **Hard-coded values.** Some values are fixed in the compose file and cannot be
  changed from `.env`: `DB_ENGINE=postgres`, `DATABASE_URL=postgresql://agendau@db:5432/agendau`,
  and the frontend build argument `BACKEND_INTERNAL_URL=http://backend:8000`. To change them, use an
  override file (section 6.2).
- **Non-Docker backend.** `app/database.py` and `alembic/env.py` call `load_dotenv()`. They load
  `backend/.env`, or if that does not exist, the **repository-root `.env`**. Values already set in your
  shell win over the file. A root `.env` used for Docker therefore also applies to local `uvicorn` runs.
- **Secrets.** Keep real values in `.env` (ignored by git through `.env.*`). Never commit them,
  and never put them in `docker-compose.yml` or in a file tracked by git.

### 3.2 Backend (`backend` service)

| Variable | Code default | Compose default | Required | Meaning and example |
|---|---|---|---|---|
| `ENV` | none (required) | `local` | **Yes**: the backend refuses to start if it is unset or not `local`, `production` or `test` | `local` enables the admin seed, `create_all` in the app, the `admin` login alias, and CORS `*`. `test` forces in-memory SQLite. `production` restricts CORS to `FRONTEND_URL`, hides the `/debug/routes-markdown` route list, and skips the admin seed. Example: `ENV=production` |
| `AUTH_DISABLED` | unset (login on) | `true` | No | Only the exact value `true` (case-insensitive) turns on no-auth mode. Rules in section 1. Example: `AUTH_DISABLED=false` |
| `DB_ENGINE` | `sqlite` | `postgres` (fixed) | No | `sqlite` or `postgres`. Any other value stops startup. |
| `DATABASE_URL` | none | `postgresql://agendau@db:5432/agendau` (fixed) | Yes when `DB_ENGINE=postgres` | Postgres URL. `postgres://` and `postgresql://` both work; the driver is set automatically. Example: `postgresql://user:pass@db.example.com:5432/agendau` |
| `SQLITE_PATH` | `./data/dev.db` | not set | Only with `DB_ENGINE=sqlite` | SQLite file path. Example: `SQLITE_PATH=./data/dev.db` |
| `SECRET_KEY` | none | `local-dev-not-secret` | Yes when login is on | Signs login tokens (HS256). With login on, startup fails if it is missing, or (outside `ENV=local`) if it is a public placeholder such as the compose default. Shorter than 32 characters only logs a warning. See section 4.1. |
| `ALGORITHM` | `HS256` | `HS256` | No | JWT algorithm. Keep `HS256`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | `60` | No | Token lifetime in minutes. Must be an integer. Example: `ACCESS_TOKEN_EXPIRE_MINUTES=60` |
| `FRONTEND_URL` | `http://localhost:3000` | `http://localhost:3000` | No, but set your public origin on a server | The one browser origin allowed by CORS when `ENV` is not `local`. Example: `FRONTEND_URL=https://agendau.example.com` |
| `MIGRATION_DATABASE_URL` | none; falls back to `DATABASE_URL` | not used | No | Used only by Alembic (`backend/alembic/env.py`). Use a direct Postgres URL, not a transaction pooler. Example: `MIGRATION_DATABASE_URL=postgresql://user:pass@db.example.com:5432/agendau` |

### 3.3 Frontend (`frontend` service)

| Variable | When read | Default | Required | Meaning and example |
|---|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | **Build time**, inlined into the JavaScript the **browser** runs | empty, so the browser uses the same-origin `/backend` path | No. Leave empty in Docker. | Base URL for API calls. Only set it when the backend is reachable directly from the browser, such as `http://localhost:8000` for a non-Docker run. Changing it needs a rebuild (`up --build`). |
| `BACKEND_INTERNAL_URL` | **Build time** (Docker build argument): `frontend/next.config.ts` reads it in `rewrites()`, which Next evaluates during `next build` | `http://localhost:8000` in code; `http://backend:8000` in compose | Compose sets it | Where the Next.js server forwards `/backend/*`. It is server-side only (not `NEXT_PUBLIC_`). Changing it needs a rebuild. |
| `FRONTEND_PORT` | Compose substitution | `3000` | No | Host port for the frontend. Example: `FRONTEND_PORT=3001` |
| `FRONTEND_BIND` | Compose substitution | `127.0.0.1` | No | Host address the port is published on. Keep `127.0.0.1` behind a reverse proxy on the same host. `0.0.0.0` exposes it to every network the machine is on (use only with real login). |

> **Pitfall: `NEXT_PUBLIC_API_URL` is for the browser.** The browser cannot resolve Docker
> service names such as `http://backend:8000`. Setting that value makes every request fail.
> Keep it empty in Docker. The browser then calls `/backend/...` on the same origin, and
> the frontend forwards those calls to the backend over the internal Docker network.

### 3.4 Compose and database (`db` service)

The `db` service is `postgres:17-alpine` with user `agendau`, database `agendau`,
and `POSTGRES_HOST_AUTH_METHOD=trust`. It has **no password**, so the compose
network is its only access control. Its port is not published. The compose file does
not read any variable for the database. To use your own database, see section 6.2.

---

## 4. Self-hosting on your own server (mode c)

### 4.1 Generate a SECRET_KEY

Use a random value of at least 32 characters. Run either command:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
openssl rand -base64 48
```

Store it only in `.env` on the server. If you change it, every user is logged out.

### 4.2 Create the `.env` file on the server

Create `.env` next to `docker-compose.yml`:

```bash
ENV=production
AUTH_DISABLED=false
SECRET_KEY=<the value from 4.1>
FRONTEND_URL=https://agendau.example.com
# optional
ACCESS_TOKEN_EXPIRE_MINUTES=60
# FRONTEND_BIND=0.0.0.0   # only if no reverse proxy runs on this host (see 4.5)
```

Leave `NEXT_PUBLIC_API_URL` unset. The bundled Postgres container is used unless you
add the override in section 6.2. Set `FRONTEND_PORT` only if port 3000 is taken.

What `ENV=production` changes:

- **CORS:** only `FRONTEND_URL` is allowed.
- **Admin seed:** none. No `admin` / `admin` account is created.
- **Login alias:** `admin` is not mapped to `admin@agendau.local`.
- **Tables:** the Docker entrypoint still runs `create_all` on every start, so a fresh
  compose database gets all tables automatically. A plain (non-Docker) run with
  `ENV=production` creates no tables. Use Alembic for that case (section 6.4).
- **Debug route:** `/debug/routes-markdown` returns a message instead of the route list.

### 4.3 Start the stack

```bash
docker compose up -d --build
docker compose logs -f backend   # wait for "Application startup complete"
```

The frontend is built while the image is built (`--build`), which can take several
minutes the first time. After that, restarts are fast. If the backend exits right away,
read `docker compose logs backend`: missing `SECRET_KEY` or `AUTH_DISABLED` problems are
reported there at startup.

### 4.4 Create the first account (the owner)

With `ENV=production` there is no seeded admin. Create your creator account from the
server, **before** you share the URL:

```bash
docker compose exec backend python -m app.cli create-admin --email you@example.com --name "Your Name"
```

It prompts for the password twice. The password must have 6–128 characters, an uppercase
letter, and a digit (the signup rules). For scripts, pass it in the `AGENDAU_PASSWORD`
environment variable instead (`docker compose exec -e AGENDAU_PASSWORD=... backend ...`).
It is never accepted as a command-line argument.

Other operator commands:

```bash
# Make an existing account a creator (its password is not changed)
docker compose exec backend python -m app.cli create-admin --email someone@example.com --promote

# Set a new password for an account (forgotten password)
docker compose exec backend python -m app.cli reset-password --email you@example.com
```

Notes:

- Signup always creates a `viewer`, even on an empty database, so nobody can claim the
  owner role by signing up first. `create-admin` is the only way to get the first creator
  on a server.
- Login and signup are rate-limited (section 6.5).
- Creators can change other users' roles on the admin users page
  (`PATCH /auth/users/{id}/role`).

### 4.5 Put HTTPS in front of port 3000

The app is plain HTTP. Put a reverse proxy with a TLS certificate in front of it. The
browser must use HTTPS, or login tokens travel in clear text.

1. Keep the default `FRONTEND_BIND=127.0.0.1`: the port is then reachable only from the
   server itself, which is exactly what the proxy needs.

2. Example with Caddy, which obtains and renews certificates automatically once
   the domain's DNS points at the server and ports 80 and 443 are open:

   ```
   agendau.example.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```

   Any reverse proxy that forwards to `127.0.0.1:3000` works (nginx, Traefik, and others).
   The proxy only needs to forward the request. No special path rules are required, because
   the frontend handles `/backend/*` itself.

3. Set `FRONTEND_URL` to the public `https://` origin, and restart with
   `docker compose up -d`.

Firewall: allow inbound 80 and 443. Do not open port 3000.

### 4.6 Updating to a new version

```bash
docker compose down          # keeps data
git pull
docker compose up -d --build # rebuilds images and applies new code
```

Before updating, take a backup (section 2.3). Data stays in the `pg_data` volume.

- **New tables** are created automatically on start (`create_all`).
- **Changed or new columns** are not. `create_all` never alters existing tables.
  Those changes need an Alembic migration (section 6.4).
- Migrations are not run automatically. Check `backend/alembic/versions/` for new
  files before updating, then run them inside the container (section 6.4).

---

## 5. Hosted deployment (mode d)

The Vercel + Supabase deployment is documented in [DEPLOYMENT.md](./DEPLOYMENT.md).
It uses Alembic against Supabase, `DB_ENGINE=postgres`, the transaction pooler,
and no compose file.

---

## 6. Advanced configuration

### 6.1 Non-Docker run (for development)

See [DEPLOYMENT.md](./DEPLOYMENT.md#starting-without-docker-optional). Set
`ENV=local`, `DB_ENGINE=sqlite` (the default), and `SECRET_KEY`, then run
`uv run uvicorn app.main:app --reload` in `backend/`.

### 6.2 Use your own Postgres instead of the bundled one

Create `docker-compose.override.yml` and point the backend at your database. Keep the
URL, which contains the password, in `.env`:

```yaml
services:
  backend:
    environment:
      DATABASE_URL: ${EXTERNAL_DATABASE_URL:?set EXTERNAL_DATABASE_URL in .env}
```

```bash
# .env
EXTERNAL_DATABASE_URL=postgresql://agendau:<password>@db.example.com:5432/agendau
```

The override replaces the `DATABASE_URL` value that the compose file sets. `DB_ENGINE`
stays `postgres`. The bundled `db` container still starts, but nothing uses it.
Make sure the backend container can reach the host and that the user has rights to create tables.

### 6.3 Reach the database from the host (for Alembic, or a SQL shell)

The bundled `db` port is not published. For a short session, publish it on localhost
only, then remove the change. Any user or process on the host can connect to this
trust-auth database through the published port.

```yaml
services:
  db:
    ports:
      - "127.0.0.1:5432:5432"
```

### 6.4 Run Alembic migrations

The backend image ships Alembic and its revisions, and the container already has
`DATABASE_URL`, so run it there:

```bash
docker compose exec backend alembic current
docker compose exec backend alembic upgrade head
```

Notes:

- The baseline revision is `fbdfc6041a6d` (initial schema). It matches what `create_all`
  creates. A database built by `create_all` has no `alembic_version` table. Run
  `docker compose exec backend alembic stamp fbdfc6041a6d` **once** on such a database, then
  `upgrade head` for later revisions. Without the stamp, `upgrade` tries to create tables that
  already exist.
- The first migration uses Postgres-only SQL. It does not work on SQLite.
- Revision `3c1e9a7d2b4f` adds the `auth_attempts` table used by login/signup rate limiting.
  Login and signup fail with `500` until it is applied on a database managed by Alembic.

### 6.5 Login and signup rate limits

- Login: after 5 failed attempts for one account, or 20 failed attempts from one client IP,
  within 15 minutes, further logins answer `429 Too Many Requests` with a `Retry-After`
  header until the window passes. Successful logins are not counted.
- Signup: at most 5 attempts per client IP per hour.
- Counters live in the `auth_attempts` table, so they hold across workers and instances.
  Nothing is limited in no-auth mode.
- The client IP is the **last** `X-Forwarded-For` entry (the address the frontend proxy
  saw), or the TCP peer when the header is absent. This is only trustworthy while the
  backend is reachable solely through the frontend proxy, as in the bundled compose file.
  If you publish the backend port directly, a client can forge that header and bypass the
  per-IP limits (the per-account login limit still holds).
- `alembic/env.py` prefers `MIGRATION_DATABASE_URL` over `DATABASE_URL`. Use a direct Postgres
  connection, not a transaction-mode pooler (port 6543 on Supabase).
- **Running Alembic from a checkout instead** (outside the container): `alembic/env.py` also
  loads the repository-root `.env`. If that file holds another database's URL (for example
  production), Alembic will connect there. Always pass `MIGRATION_DATABASE_URL` explicitly in
  the shell, which takes precedence:

  ```bash
  cd backend && uv sync
  MIGRATION_DATABASE_URL=postgresql://agendau@127.0.0.1:5432/agendau uv run alembic current
  ```

---

## 7. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Backend exits at start: `ENV must be one of local, production, test` | `ENV` is unset, blank, or misspelled (for example `prod`). There is no default. | Set `ENV=production` on a server, `ENV=local` on a personal machine. |
| Login or signup answers "Too many attempts" (`429`) | A rate limit was reached (section 6.5) | Wait for the time in `Retry-After` (at most 15 minutes for login, 1 hour for signup). |
| Backend exits at start: `AUTH_DISABLED=true is only allowed when ENV=local` | `ENV` is not `local`, or the database is Supabase, and `AUTH_DISABLED` is `true`. Compose defaults `AUTH_DISABLED` to `true`. | Set `AUTH_DISABLED=false` in `.env` for any server. |
| Backend exits at start: `SECRET_KEY is required when login is enabled` | Login is on and `SECRET_KEY` is unset | Set `SECRET_KEY` (section 4.1) and restart. |
| Backend exits at start: `SECRET_KEY is a public placeholder` | `ENV` is not `local` and the key is the compose default or another placeholder | Generate a real key (section 4.1). |
| The app opens on the server but not from another device | The port is published on `127.0.0.1` (default) | Put a reverse proxy in front (section 4.5), or set `FRONTEND_BIND=0.0.0.0` (in no-auth mode, only on a network you trust: everyone who reaches the port is the creator). |
| Forgot the creator password | No self-service reset | `docker compose exec backend python -m app.cli reset-password --email you@example.com` |
| An `admin` / `admin` account exists on a server | `ENV` was left at `local` with login on. The seed created that account on an empty database. | Anyone who logs in as `admin` with the default password gets a creator account. Change the password now, and check the user list for accounts you do not recognize. Or run `docker compose down -v`, set `ENV=production`, and start again (deletes all data). |
| Browser: "Can't reach the server", or `/backend/...` returns 404 or 502 | `NEXT_PUBLIC_API_URL` was set to a Docker service name, or the frontend has not finished building. | Leave `NEXT_PUBLIC_API_URL` empty. Wait for the frontend log to show the server is listening. Then `docker compose up -d --build`. |
| Changing `NEXT_PUBLIC_API_URL` has no effect | It is a build-time value | Run `docker compose up -d --build` |
| `Bind for 127.0.0.1:3000 failed: port is already allocated` | Another process uses port 3000 (for example a dev server) | Set `FRONTEND_PORT=3001` in `.env`, then open http://localhost:3001 |
| Backend exits at start: `DATABASE_URL must be set when DB_ENGINE=postgres` | Non-Docker run with `DB_ENGINE=postgres` and no URL | Set `DATABASE_URL`, or use `DB_ENGINE=sqlite` |
| Schema changes do not show up on an old database | `create_all` never alters existing tables | Run the Alembic migration (section 6.4) |
| Data disappeared | `docker compose down -v` was run, or the project folder was renamed (the volume name changes) | `docker volume ls` shows the existing volumes. Restore from a backup (section 2.3). |
| Variables in `.env` seem ignored | The file is not next to `docker-compose.yml`, or a shell variable overrides it | Compose reads only the `.env` in the project folder. Compare `docker compose config` output. |
| Database check: `docker compose ps` shows `db` unhealthy | Postgres is still starting, or the volume is corrupt | `docker compose logs db`. Wait for the healthcheck. |

Useful commands:

```bash
docker compose ps                     # service status and health
docker compose logs -f backend        # backend log
docker compose config                 # resolved configuration (shows effective values)
curl -s http://localhost:3000/backend/health   # expect {"status":"ok",...}
curl -s http://localhost:3000/backend/health-db  # expect "database":"connected"
```

---

## 8. Known gaps

These are limitations of the current code, not features that exist elsewhere:

1. **No self-service password reset** (no email flow). An operator resets passwords with
   the CLI (section 4.4).
2. **Compose hard-codes the database settings.** `DATABASE_URL` and `DB_ENGINE` cannot be set
   from `.env`; an override file is needed (section 6.2).
3. **Migrations are not applied automatically** on start. Run them with
   `docker compose exec backend alembic upgrade head` (section 6.4).
4. **`ACCESS_TOKEN_EXPIRE_MINUTES` has different defaults**: 30 in the code, 60 in compose.
5. **Root `.env` is loaded by non-Docker runs** (backend and Alembic), not only by compose.

---

## Related

- [DEPLOYMENT.md](./DEPLOYMENT.md): hosted deployment (Vercel + Supabase), Alembic baseline, checklists.
- [ARCHITECTURE.md](./ARCHITECTURE.md): code layout.
- [AGENTS.md](../AGENTS.md): project conventions and the engine selection rules.
- [`.env.example`](../.env.example): every variable above, with defaults.
