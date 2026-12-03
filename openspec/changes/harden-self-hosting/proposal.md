## Why

Running AgendaU on your own server is now documented (`docs/SELF_HOSTING.md`). Writing that guide surfaced several gaps that make self-hosting unsafe or awkward:

- **No supported way to create the first admin** outside `ENV=local`. The only path is "the first person to sign up becomes creator", so whoever reaches a fresh instance first owns it. There is also no way to reset a forgotten password.
- **`SECRET_KEY` is never validated.** If it is missing, signup works and login returns 500. If it is the public compose default (`local-dev-not-secret`), anyone can forge tokens for any account.
- **Unsafe defaults when published.** `docker-compose.yml` defaults to `ENV=local` and `AUTH_DISABLED=true`, and publishes port 3000 on every interface. A server started without a `.env` exposes a no-login creator instance to the whole network.
- **Migrations cannot run in the container.** Alembic is a runtime dependency, but `alembic/` and `alembic.ini` are not copied into the backend image.
- **The frontend container runs `next build` on every start**, so every restart takes minutes. There is no `.dockerignore`, so host `node_modules`, `.next` and `.env*` files can end up in the build context.
- **Stale docs and code:** `backend/app/config.py` is empty but `ARCHITECTURE.md` describes it, and `main.py` mentions a `python -m app.init_db` that does not exist.

## What Changes

- **Signing key check at startup:** when login is enabled outside `ENV=test`, the backend refuses to start if `SECRET_KEY` is missing. Outside `ENV=local`, it also refuses to start if the key is a known public placeholder. A key shorter than 32 characters only logs a warning.
- **Operator CLI** `python -m app.cli`:
  - `create-admin`: creates a creator account, or promotes an existing one with `--promote`.
  - `reset-password`: sets a new password for an account.
  - Passwords come from an interactive prompt or the `AGENDAU_PASSWORD` environment variable, and must pass the signup strength rules.
  - Run it inside the container: `docker compose exec backend python -m app.cli ...`.
- **Safer compose default:** the frontend port is published on `127.0.0.1` by default (`FRONTEND_BIND`). A server must opt in with `FRONTEND_BIND=0.0.0.0`, or put a reverse proxy on the same host.
- **Backend image** ships `alembic/` and `alembic.ini`, so `docker compose exec backend alembic upgrade head` works. A `.dockerignore` is added.
- **Frontend image** builds at image build time (`npm run build` in the Dockerfile; `BACKEND_INTERNAL_URL` is a build argument defaulting to `http://backend:8000`), and starts with `npm start`. A `.dockerignore` is added.
- **Cleanup:** delete the empty `app/config.py`, fix the stale comment and `ARCHITECTURE.md`, and update `SELF_HOSTING.md`, `DEPLOYMENT.md` and `.env.example`.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `auth`: adds the signing-key startup check and the operator CLI for admin bootstrap and password reset.

## Impact

- **Backend:** `app/auth.py`, `app/main.py`, new `app/cli.py`, `Dockerfile`, new `.dockerignore`.
- **Frontend:** `Dockerfile`, new `.dockerignore`.
- **Compose:** `docker-compose.yml` (port bind and build arg).
- **Docs:** `docs/SELF_HOSTING.md`, `docs/DEPLOYMENT.md`, `docs/ARCHITECTURE.md`, `.env.example`.
- **Hosted (Vercel):** unaffected unless `SECRET_KEY` is a placeholder. A missing key there already breaks login today.
- **Local Docker users:** the app is now reachable at `http://localhost:3000` only, not from other devices on the LAN, unless `FRONTEND_BIND=0.0.0.0` is set.
