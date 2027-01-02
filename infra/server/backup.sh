#!/usr/bin/env bash
# Every night: the database and the files, to another AWS account.
# The server can only encrypt. The key that opens the copy is kept outside of AWS.
set -euo pipefail
source "$(dirname "$0")/common.sh"

if ! grep -q '^COPY_BUCKET=.' "$base/.env"; then
  echo 'There is no other account yet, so there is no copy.'
  note off
  exit
fi
work=$(mktemp -d)
readonly work
finish() {
  local code=$?
  rm -f "$work/dump" "$work/dump.cms"
  rmdir "$work"
  if ((code == 0)); then
    note 'done'
  else
    note failed
    alert 'falló la copia de respaldo de hoy'
  fi
  exit "$code"
}
trap finish EXIT

# Whole before it travels, so half a copy never looks like a good one.
compose run --rm -T dump >"$work/dump"
openssl cms -encrypt -binary -aes-256-gcm -outform DER \
  -in "$work/dump" -out "$work/dump.cms" "$base/copy.pem"
compose run --rm -T copy <"$work/dump.cms"
