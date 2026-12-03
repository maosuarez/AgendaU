## Context

`docker-compose.yml` is designed to run with no `.env` on a personal machine: `ENV=local`, `AUTH_DISABLED=true`. `assert_auth_mode_is_safe` refuses no-auth mode outside `ENV=local` or against Supabase. It cannot tell a laptop from a server that also runs with `ENV=local`. Signup makes the first profile a creator. `ENV=local` with auth enabled seeds `admin` / `admin` on an empty DB.

## Decisions

**1. Keep the zero-config defaults and bind to localhost.** Changing the compose defaults to "auth on" would break the documented `docker compose up` experience with no `.env`. Binding the published port to `127.0.0.1` by default (`${FRONTEND_BIND:-127.0.0.1}`) closes the actual risk instead: a forgotten server is not reachable from the network. A reverse proxy on the same host still reaches `127.0.0.1:3000`. Exposing the port directly is an explicit opt-in (`FRONTEND_BIND=0.0.0.0`). Trade-off: other devices on the LAN cannot reach a local instance unless the user opts in.

**2. Signing key check in the startup path, next to the no-auth guard.** `assert_secret_key_is_safe(env, auth_disabled, key)` is called from `main.py`:
- Auth disabled, or `ENV=test`: no check.
- Missing or blank key: refuse to start, in any environment. Today this fails later as a 500 on login.
- Key in the known public placeholders (`local-dev-not-secret`, `change-me`, `changeme`, `secret`, `your-secret-key`) and `ENV` not `local`: refuse to start. In `ENV=local` this is allowed, so `AUTH_DISABLED=false docker compose up` keeps working with no `.env`.
- Key shorter than 32 characters: warn only. Refusing could take down an existing hosted deployment whose key is short but private.

**3. Operator CLI instead of an HTTP bootstrap endpoint.** An endpoint that creates the first admin has to be protected by something, such as a setup token, and would itself become an attack surface. A CLI run inside the container needs shell access to the host, which already implies full control. It uses `argparse` (stdlib, no new dependency) and `SessionLocal`.
- `create-admin --email E [--name N] [--promote]`: creates a creator. If the email exists, it fails unless `--promote` is passed, in which case it only sets role `creator` and leaves the password alone.
- `reset-password --email E`: sets a new password.
- Password source: the `AGENDAU_PASSWORD` environment variable (for scripts), otherwise `getpass` with a confirmation prompt. It is never accepted as a command-line argument, so it does not land in shell history or `ps`. It is validated with the same rules as signup (`ProfileCreate`: 6–128 characters, an uppercase letter, a digit).
- Exit codes: 0 on success, 1 on a validation or state error, with a one-line message on stderr.

The "first signup becomes creator" rule stays. The CLI lets an operator create the admin before opening the instance, which removes the race.

**4. Build the frontend in the image.** `next build` evaluates `rewrites()` at build time, which is why the CMD built at start: to pick up `BACKEND_INTERNAL_URL` from the runtime environment. Compose hard-codes that value to `http://backend:8000`, so it is passed as a build argument with that default instead. Restarts become instant. The dev override (`npm run dev`) is unaffected. Trade-off: changing `BACKEND_INTERNAL_URL` requires `--build`. That is acceptable because it only changes when the topology changes.

**5. Alembic in the backend image.** Copy `alembic/` and `alembic.ini`. `alembic/env.py` reads `DATABASE_URL` from the environment, which the container already has. `create_all` in the entrypoint stays as is: it creates missing tables on a fresh DB, and Alembic handles later schema changes.

## Risks

- **A hosted deployment with a placeholder `SECRET_KEY` stops starting.** That is intended: such a deployment is forgeable today. `DEPLOYMENT.md` calls this out.
- **WSL2 / Docker Desktop:** a `127.0.0.1` bind is reachable from the Windows host through localhost forwarding. This needs to be verified on the maintainer's machine.
