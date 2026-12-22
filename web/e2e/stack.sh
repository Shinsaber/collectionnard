#!/bin/sh
# Pile jetable des contrôles dans un navigateur (web/e2e, docs/tests.md § 1) : PostgreSQL dans un dossier
# temporaire, migrations et seed de démonstration, serveur compilé depuis server/. Lancé par playwright.config.ts
# (webServer) dans `nix develop .#e2e`, en local comme en CI ; tout est supprimé à l'arrêt. Ne touche ni ./.pgdata,
# ni la base de docker compose, ni leurs ports.
set -eu

PG_PORT="${E2E_PG_PORT:-55440}"
API_PORT="${E2E_API_PORT:-18080}"
here="$(cd "$(dirname "$0")" && pwd)"
server="$here/../../server"
dir="$(mktemp -d "${TMPDIR:-/tmp}/colec-e2e.XXXXXX")"
srv=""

cleanup() {
  [ -n "$srv" ] && kill "$srv" 2>/dev/null || true
  pg_ctl -D "$dir/pg" -m fast stop >/dev/null 2>&1 || true
  rm -rf "$dir"
}
trap cleanup EXIT
trap 'exit 143' INT TERM

initdb -D "$dir/pg" -U colec --auth=trust >/dev/null
pg_ctl -D "$dir/pg" -l "$dir/pg.log" -w \
  -o "-p $PG_PORT -k '' -c listen_addresses=127.0.0.1" start >/dev/null
createdb -h 127.0.0.1 -p "$PG_PORT" -U colec colec

export DATABASE_URL="postgres://colec@127.0.0.1:$PG_PORT/colec?sslmode=disable"
(cd "$server" && go build -o "$dir/colec-server" .)
# Migrations, paquets de domaine et seed (le serveur cherche db/ depuis server/), par le propriétaire des tables, qui
# ouvre au serveur son rôle colec_app, comme en production (audit S-021, migration 041) : les parcours éprouvent ses
# droits (mot de passe sans effet ici, `--auth=trust`).
(cd "$server" && SEED_ON_EMPTY=true POSTGRES_APP_PASSWORD=e2e LOG_LEVEL=warn "$dir/colec-server" migrate)

cd "$server"
DATABASE_URL="postgres://colec_app@127.0.0.1:$PG_PORT/colec?sslmode=disable" \
  PORT="$API_PORT" \
  JWT_SECRET="e2e-e2e-e2e-e2e-e2e-e2e-e2e-e2e-e2e-0" \
  UPLOAD_DIR="$dir/uploads" \
  LOGIN_RATE_LIMIT=1000 \
  LOG_LEVEL=warn \
  "$dir/colec-server" &
srv=$!
wait "$srv"
