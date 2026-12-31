#!/usr/bin/env bash
# Local Supabase CLI database only; no arbitrary connection string or hosted project.
set -euo pipefail
if [[ "${1:-}" != "--disposable-local" || ! "${2:-}" =~ ^[[:xdigit:]]{8}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{12}$ || "$#" -ne 2 ]]; then
  echo "Usage: $0 --disposable-local <QA organization UUID>" >&2
  exit 2
fi
# Do not inherit libpq service/host routing; the host and port below are fixed.
unset PGSERVICE PGSERVICEFILE PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGOPTIONS PGSSLMODE PGREQUIRESSL
root="$(cd "$(dirname "$0")/.." && pwd)"
exec psql -X --host=127.0.0.1 --port=54322 --username=postgres --dbname=postgres \
  --set=ON_ERROR_STOP=1 --set="qa_org_id=$2" --set=qa_seed_confirm=LOCAL_DISPOSABLE_QA \
  --file="$root/supabase/seed_data.sql"
