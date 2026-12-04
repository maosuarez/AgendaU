#!/usr/bin/env bash
# Run the catalog publisher (app.catalog_publish) against the Supabase production database.
#
# Uses the same credentials file as migrate_prod.sh: backend/.env.migration with a
# MIGRATION_DATABASE_URL line (session pooler, port 5432). The URL is handed to the
# publisher as DATABASE_URL inside the child process only and is never printed.
#
# Usage (from anywhere; confirmations need an interactive terminal):
#   backend/scripts/catalog_prod.sh publish SNAPSHOT.json --dry-run
#   backend/scripts/catalog_prod.sh publish SNAPSHOT.json
#   backend/scripts/catalog_prod.sh runs --term 2027-1
#   backend/scripts/catalog_prod.sh revert --term 2027-1
set -euo pipefail

BACKEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$BACKEND_DIR/.env.migration"

if [[ $# -eq 0 ]]; then
  sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 1
fi
if ! command -v uv >/dev/null 2>&1; then
  echo "error: uv is not installed (https://docs.astral.sh/uv/)" >&2
  exit 1
fi
if [[ ! -f "$ENV_FILE" ]]; then
  echo "error: $ENV_FILE not found. Create it with a MIGRATION_DATABASE_URL line." >&2
  exit 1
fi

# Snapshot paths given relative to the caller's directory keep working after cd.
args=()
for arg in "$@"; do
  if [[ "$arg" != -* && -e "$arg" ]]; then
    args+=("$(cd "$(dirname "$arg")" && pwd)/$(basename "$arg")")
  else
    args+=("$arg")
  fi
done

cd "$BACKEND_DIR"
exec uv run --frozen --env-file "$ENV_FILE" \
  bash -c 'test -n "${MIGRATION_DATABASE_URL:-}" || { echo "error: no MIGRATION_DATABASE_URL in .env.migration" >&2; exit 1; }
           ENV=production DB_ENGINE=postgres DATABASE_URL="$MIGRATION_DATABASE_URL" \
           exec python -m app.catalog_publish "$@"' catalog_prod "${args[@]}"
