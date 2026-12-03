# Tasks

## 1. Backend

- [x] 1.1 `app/auth.py`: `assert_secret_key_is_safe(env, auth_disabled, key)`, called from `main.py` after the no-auth guard.
- [x] 1.2 `app/cli.py`: `create-admin` (with `--promote`) and `reset-password`; password from `AGENDAU_PASSWORD` or getpass, validated with the signup rules.
- [x] 1.3 Tests for the key check and the CLI.
- [x] 1.4 Delete the empty `app/config.py`; fix the stale `app.init_db` comment in `main.py`.

## 2. Containers

- [x] 2.1 Backend `Dockerfile` copies `alembic/` and `alembic.ini`; add `backend/.dockerignore`.
- [x] 2.2 Frontend `Dockerfile` builds at image build time with `BACKEND_INTERNAL_URL` as a build arg; `CMD npm start`; add `frontend/.dockerignore`.
- [x] 2.3 `docker-compose.yml`: publish on `${FRONTEND_BIND:-127.0.0.1}`; pass `BACKEND_INTERNAL_URL` build arg.

## 3. Docs

- [x] 3.1 `docs/SELF_HOSTING.md`: CLI bootstrap and reset, `FRONTEND_BIND`, key check, Alembic in the container, rebuild semantics; shrink "Known gaps".
- [x] 3.2 `docs/DEPLOYMENT.md`, `docs/ARCHITECTURE.md`, `.env.example`, `AGENTS.md` env table.

## 4. Verify

- [x] 4.1 `uv run pytest` passes; `npm run lint` passes; `openspec validate harden-self-hosting` is valid.
- [x] 4.2 `docker compose config` resolves; images build; the CLI and `alembic current` run inside the backend container.
