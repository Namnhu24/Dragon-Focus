#!/usr/bin/env bash
# Runs ALL migrations on a throw-away local PostgreSQL (Supabase's auth schema is stubbed), then the SQL and end-to-end suites.
# Needs: postgresql (psql, server running as the "postgres" OS user), python3, node + `npm i jsdom` in supabase/tests/e2e.
# Usage (as root on a disposable box):  bash supabase/tests/run-tests.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; MIG="$HERE/../migrations"
su postgres -c "psql -q -c 'drop database if exists dftest' -c 'create database dftest'" 2>/dev/null
su postgres -c "psql -q -d dftest -v ON_ERROR_STOP=1 -f $HERE/stub_auth.sql"
for f in "$MIG"/*.sql; do echo "migration: $(basename "$f")"; su postgres -c "psql -q -d dftest -v ON_ERROR_STOP=1 -f $f" 2>&1 | grep -v NOTICE || true; done
python3 "$HERE/module2_rpc_test.py"
python3 "$HERE/module3_farm_ledger_test.py"
python3 "$HERE/module4_farm_care_test.py"
python3 "$HERE/module5_upgrade_income_ach_test.py"
python3 "$HERE/module6_fixes_test.py"
python3 "$HERE/module7_tasks_islands_test.py"
(cd "$HERE/e2e" && npm i --no-audit --no-fund >/dev/null && node bridge_e2e.js && node offline_check.js)
