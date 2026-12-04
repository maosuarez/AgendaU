#!/bin/sh
set -e

# Bring the schema to the latest migration once, before the workers start
# (several workers migrating at the same time would race). Empty databases
# are created from scratch; databases created by older versions with
# create_all are stamped and then upgraded. See app/db_upgrade.py.
python -m app.db_upgrade

exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
