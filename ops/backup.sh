#!/bin/bash
set -euo pipefail
umask 077
export PGHOST=db.ozrwtsnlgfuhabmtvrbj.supabase.co PGPORT=5432 PGUSER=postgres PGDATABASE=postgres PGSSLMODE=verify-full
export PGSSLROOTCERT=/etc/unifiedcard/supabase-ca.crt PGPASSFILE=/etc/unifiedcard/pgpass
unset PGSERVICE PGHOSTADDR
dir=/var/backups/unifiedcard
install -d -m 700 "$dir"
file="$dir/$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --no-password --format=custom --schema=public --schema=ur --file="$file.partial"
pg_restore --list "$file.partial" >/dev/null
mv "$file.partial" "$file"
sha256sum "$file" > "$file.sha256"
