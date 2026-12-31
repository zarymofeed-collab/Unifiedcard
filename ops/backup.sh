#!/bin/bash
set -euo pipefail
umask 077
export PGHOST=db.ozrwtsnlgfuhabmtvrbj.supabase.co PGPORT=5432 PGUSER=postgres PGDATABASE=postgres PGSSLMODE=verify-full
export PGSSLROOTCERT=/etc/unifiedcard/supabase-ca.crt PGPASSFILE=/etc/unifiedcard/pgpass
unset PGSERVICE PGHOSTADDR
recipients=/etc/unifiedcard/backup-recipients.txt
test -s "$recipients"
command -v age >/dev/null
dir=/var/backups/unifiedcard
install -d -m 700 "$dir"
work=$(mktemp -d "$dir/.backup.XXXXXXXX")
trap 'rm -f -- "$work/database.dump.age" "$work/settings.tar.age" "$work/SHA256SUMS"; rmdir -- "$work"' EXIT
pg_dump --no-password --format=custom --schema=public --schema=ur |
  age --recipients-file "$recipients" --output "$work/database.dump.age"
tar -C /etc -cf - unifiedcard |
  age --recipients-file "$recipients" --output "$work/settings.tar.age"
(
  cd "$work"
  sha256sum database.dump.age settings.tar.age > SHA256SUMS
)
backup="$dir/$(date -u +%Y%m%dT%H%M%SZ)-${work##*.}"
mv -T -- "$work" "$backup"
trap - EXIT
