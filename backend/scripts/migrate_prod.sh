#!/usr/bin/env bash
# Apply Alembic migrations to the Supabase production database.
#
# Credentials come from backend/.env.migration (gitignored), a single line:
#   MIGRATION_DATABASE_URL='postgresql://postgres.<ref>:<password>@<pooler-host>:5432/postgres'
# (Supabase "Session pooler", port 5432 -- not the 6543 transaction pooler.)
# The URL is passed to uv via --env-file and is never printed by this script.
#
# Usage (from anywhere):
#   backend/scripts/migrate_prod.sh            # show current revision, upgrade to head, show again
#   backend/scripts/migrate_prod.sh current    # only show the applied revision
#   backend/scripts/migrate_prod.sh check      # list pending migrations without applying them
set -euo pipefail

BACKEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$BACKEND_DIR/.env.migration"
ACTION="${1:-upgrade}"

if ! command -v uv >/dev/null 2>&1; then
  echo "error: uv is not installed (https://docs.astral.sh/uv/)" >&2
  exit 1
fi
if [[ ! -f "$ENV_FILE" ]]; then
  echo "error: $ENV_FILE not found. Create it with a MIGRATION_DATABASE_URL line." >&2
  exit 1
fi
if ! grep -q '^MIGRATION_DATABASE_URL=' "$ENV_FILE"; then
  echo "error: $ENV_FILE has no MIGRATION_DATABASE_URL= line." >&2
  exit 1
fi

cd "$BACKEND_DIR"
alembic() { uv run --frozen --env-file "$ENV_FILE" alembic "$@"; }

case "$ACTION" in
  current)
    alembic current
    ;;
  check)
    current_rev="$(alembic current 2>/dev/null | awk '{print $1}' | tail -n1)"
    head_rev="$(alembic heads 2>/dev/null | awk '{print $1}' | tail -n1)"
    echo "Applied: ${current_rev:-<none>}"
    echo "Head:    ${head_rev}"
    if [[ "$current_rev" == "$head_rev" ]]; then
      echo "Up to date: no pending migrations."
    else
      echo "Pending migrations:"
      # `history -r A:head` includes the step that produced A ("X -> A"); drop it.
      alembic history -r "${current_rev:-base}:head" | grep -v -- "-> ${current_rev:-__none__}[ ,]" || true
    fi
    ;;
  upgrade)
    echo "== Before"
    alembic current
    echo "== Upgrading to head"
    alembic upgrade head
    echo "== After"
    alembic current
    ;;
  *)
    echo "usage: $0 [upgrade|current|check]" >&2
    exit 2
    ;;
esac
