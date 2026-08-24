# Contributing to AgendaU

Thanks for considering a contribution! AgendaU is a small monorepo (Next.js
frontend + FastAPI backend) and we'd like keeping it that way to stay easy to
run and review.

## Before you start

- For anything beyond a trivial fix, please open an issue first to discuss
  scope — it saves everyone rework.
- Read [AGENTS.md](./AGENTS.md) for the full project map: how to run each
  service, architecture, conventions, environment variables.
- Read the relevant spec(s) under [`openspec/specs/`](./openspec/specs/) for
  the capability you're touching — that's the source of truth for what the
  system is supposed to do.

## Project language conventions

The `README.md`, code comments, `AGENTS.md`, `openspec/specs/`, and `docs/`
are in **Spanish** — that's the primary language of the codebase and user
base, please keep new code comments and spec content in Spanish too. Meta
files meant for the widest possible audience (this file, `CODE_OF_CONDUCT.md`,
`SECURITY.md`, issue/PR templates, the GitHub repo description) are in
English for global discoverability.

## Local setup

```bash
git clone https://github.com/maosuarez/AgendaU.git
cd AgendaU
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

Frontend: http://localhost:3000 · Backend: http://localhost:8000/docs

See [AGENTS.md](./AGENTS.md) for running each service without Docker.

## Making a change

1. **Behavior change** (new endpoint, new validation rule, new feature):
   propose it as an OpenSpec change before writing code — `openspec/changes/`
   holds the proposal/design/tasks/delta-spec. If you use Claude Code, the
   `/opsx:propose` command scaffolds this for you; otherwise follow the
   `Requirement`/`Scenario` format used in `openspec/specs/*/spec.md`.
2. **Bug fix / refactor with no behavior change**: no OpenSpec change needed,
   just make sure the fix doesn't contradict an existing spec.
3. Write or update tests. Backend changes need coverage in `backend/tests/`
   (`pytest -vv --cov=app`); frontend changes should at least pass
   `npm run lint`.
4. Keep commits small, atomic, and reversible.
5. If the change is behavioral, archive the OpenSpec change (updates the main
   spec) as part of the PR, or note in the PR description that it's pending.

## Pull requests

- One focused change per PR — easier to review, easier to revert.
- Describe *why*, not just *what* (the diff already shows what changed).
- Make sure CI (`.github/workflows/tests.yml`) passes: backend `pytest`,
  frontend `eslint`.
- Link the issue it resolves, if any.

## Reporting bugs / requesting features

Use the issue templates under `.github/ISSUE_TEMPLATE/`. For security
vulnerabilities, see [SECURITY.md](./SECURITY.md) instead of opening a public
issue.

## Code of Conduct

This project follows the [Contributor Covenant](./CODE_OF_CONDUCT.md).
