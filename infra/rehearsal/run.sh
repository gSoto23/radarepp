#!/usr/bin/env bash
# Publishes on this computer as on the server: `npm run rehearsal`. It uses a new folder and new
# containers each time, stops those at the end and deletes nothing.
set -euo pipefail
cd "$(dirname "$0")/../.."

base=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/radarepp.XXXXXX")" && pwd -P)
mkdir -p "$base"/{releases,buckets/files,buckets/copy}
export REHEARSAL=$PWD/infra/rehearsal/compose.yaml REHEARSAL_FOLDER=$base
COMPOSE_PROJECT_NAME=radarepp-rehearsal-$(date +%s)
export COMPOSE_PROJECT_NAME
api=ghcr.io/gsoto23/radarepp-api web=ghcr.io/gsoto23/radarepp-web

compose() {
  VERSION=one docker compose --progress quiet --env-file "$base/.env" \
    -f infra/server/compose.yaml -f "$REHEARSAL" "$@"
}
finish() {
  local code=$?
  ((code == 0)) || compose logs --tail 30 || true
  compose stop || true
  exit "$code"
}
step() { printf '\n== %s\n' "$*"; }
fail() {
  echo "FAILED: $*"
  exit 1
}

step 'Images, certificates and secrets'
docker build --quiet -f infra/Dockerfile --target api -t "$api:one" . >/dev/null
docker build --quiet -f infra/Dockerfile --target web -t "$web:one" . >/dev/null
docker tag "$api:one" "$api:two"
docker tag "$web:one" "$web:two"
docker tag "$web:one" "$web:broken"
printf 'FROM %s:one\nCMD ["node", "-e", "process.exit(1)"]\n' "$api" |
  docker build --quiet -t "$api:broken" - >/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=db -addext subjectAltName=DNS:db \
  -keyout "$base/db.key" -out "$base/db.pem" 2>/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=copy \
  -keyout "$base/copy.key" -out "$base/copy.pem" 2>/dev/null
secret() { openssl rand -hex 24; }
owner=$(secret)
cat >"$base/.env" <<END
DOMAIN=localhost
ALERT_EMAIL=alertas@radarepp.test
AWS_REGION=us-east-1
DB_HOST=db
DB_NAME=radarepp
DB_OWNER=stage_owner
DB_OWNER_PASSWORD=$owner
DB_APP_PASSWORD=$(secret)
DB_AUTH_PASSWORD=$(secret)
DB_ADMIN_PASSWORD=$(secret)
DB_CA=$base/db.pem
AUTH_SECRET=$(secret)
FILES_BUCKET=files
SMTP_URL=smtp://mail:1025
MAIL_FROM=RadarEPP <avisos@radarepp.test>
COPY_BUCKET=copy
COPY_KEY=rehearsal
COPY_SECRET=$owner
END
# The owner of a database of AWS creates roles, but it is not a superuser.
cat >"$base/owner.sql" <<END
create role stage_owner login createrole createdb password '$owner';
create database radarepp owner stage_owner;
END
chmod 644 "$base"/{db.key,owner.sql}
trap finish EXIT
compose up --detach --wait db files mail
release() { cp -R infra/server "$base/releases/$1"; }
current() { basename "$(readlink "$base/current")"; }
answers() { curl -fsSk --retry 5 --retry-all-errors https://localhost:18443/api/health | grep ok >/dev/null; }
export PGPASSWORD=$owner
sql() { compose exec -T -e PGPASSWORD db psql -U stage_owner -h 127.0.0.1 -d "$1" -tAc "$2"; }

step 'The first version starts, with HTTPS and without example data'
release one
"$base/releases/one/deploy.sh"
answers
[[ $(current) == one ]] || fail 'one is not the current version'
[[ $(sql radarepp 'select count(*) from companies') == 0 ]] || fail 'there are example companies'
open=$(sql radarepp "select count(*) from pg_stat_ssl join pg_stat_activity using (pid) where usename like 'radarepp_%' and not ssl")
[[ $open == 0 ]] || fail 'the API talks to the database without encryption'

step 'The next version takes its place, and a broken one does not'
release two
"$base/releases/two/deploy.sh"
release broken
if "$base/releases/broken/deploy.sh"; then fail 'the broken version was accepted'; fi
answers
[[ $(current) == two ]] || fail 'two is not the current version'
compose ps --format '{{.Image}}' | grep -x "$api:two" >/dev/null || fail 'two is not running'

step 'The example data enters only when someone asks for it'
compose run --rm -T -e SEED_PASSWORD="$(secret)" prepare node dist/db/prepare.js --seed
companies=$(sql radarepp 'select count(*) from companies')
[[ $companies == 2 ]] || fail 'the example data is not there'

step 'The copy leaves, opens with its key and has everything'
mkdir -p "$base/buckets/files/photos"
echo invented >"$base/buckets/files/photos/one"
"$base/current/backup.sh"
"$base/current/backup.sh"
cmp "$base/buckets/files/photos/one" "$base/buckets/copy/files/photos/one"
copy=$(find "$base/buckets/copy/database" -name '*.dump.cms' | sort | tail -1)
if grep -q companies "$copy"; then fail 'the copy is not encrypted'; fi
openssl cms -decrypt -binary -inform DER -in "$copy" -inkey "$base/copy.key" -out "$base/dump"
sql radarepp 'create database restored' >/dev/null
compose exec -T -e PGPASSWORD db \
  pg_restore -U stage_owner -h 127.0.0.1 -d restored --exit-on-error <"$base/dump"
[[ $(sql restored 'select count(*) from companies') == "$companies" ]] || fail 'the copy is not complete'
noted() { sql radarepp 'select outcome from system.last_copy'; }
[[ $(noted) == 'done' ]] || fail 'the portal does not know about the copy'

step 'A copy that fails tells it'
sed -i.old 's/^COPY_BUCKET=.*/COPY_BUCKET=missing/' "$base/.env"
if "$base/current/backup.sh"; then fail 'a failed copy looked fine'; fi
curl -fsS http://127.0.0.1:18025/api/v1/messages | grep respaldo >/dev/null || fail 'nobody was told'
[[ $(noted) == failed ]] || fail 'the portal does not know that the copy failed'

step 'Errors of the system are told too'
compose stop db
curl -sk https://localhost:18443/api/health >/dev/null
"$base/current/watch.sh"
curl -fsS http://127.0.0.1:18025/api/v1/messages | grep errores >/dev/null || fail 'the errors were not told'

echo
echo "The rehearsal ended well. Its files stay in $base"
