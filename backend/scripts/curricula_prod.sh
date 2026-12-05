#!/usr/bin/env bash
# Run the study plan importer (app.curriculum_import) against the Supabase production database.
#
# Uses the same credentials file as migrate_prod.sh: backend/.env.migration with a
# MIGRATION_DATABASE_URL line (session pooler, port 5432). The URL is handed to the
# importer as DATABASE_URL inside the child process only and is never printed.
#
# Usage (from anywhere):
#   backend/scripts/curricula_prod.sh validate PLAN.json   # report only, saves nothing
#   backend/scripts/curricula_prod.sh import   PLAN.json   # create or replace the plan
set -euo pipefail

BACKEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$BACKEND_DIR/.env.migration"

if [[ $# -ne 2 ]]; then
  sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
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
if [[ ! -f "$2" ]]; then
  echo "error: $2 not found." >&2
  exit 1
fi
plan="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"

cd "$BACKEND_DIR"
exec uv run --frozen --env-file "$ENV_FILE" \
  bash -c 'test -n "${MIGRATION_DATABASE_URL:-}" || { echo "error: no MIGRATION_DATABASE_URL in .env.migration" >&2; exit 1; }
           ENV=production DB_ENGINE=postgres DATABASE_URL="$MIGRATION_DATABASE_URL" \
           exec python -m app.curriculum_import "$@"' curricula_prod "$1" "$plan"
