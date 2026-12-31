#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PGHOST=db.ozrwtsnlgfuhabmtvrbj.supabase.co PGPORT=5432 PGUSER=postgres PGDATABASE=postgres PGSSLMODE=verify-full
export PGSSLROOTCERT=/etc/unifiedcard/supabase-ca.crt PGPASSFILE=/etc/unifiedcard/pgpass
unset PGSERVICE PGHOSTADDR
for file in supabase/migrations/*.sql; do
 psql -X -w -v ON_ERROR_STOP=1 -f "$file"
done
