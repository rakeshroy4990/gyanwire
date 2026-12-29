#!/usr/bin/env bash
# Validate using a disposable local PostgreSQL 16 container, never Supabase.
set -euo pipefail
cd "$(dirname "$0")/../gyanwire-server"
if ! docker info >/dev/null 2>&1; then
  echo 'Docker is not running. Start your local Docker engine (e.g. colima start), then retry.' >&2
  exit 1
fi
container="gyanwire-history-db-smoke-$(date +%s)-$$"
export GW_HISTORY_PILOT_USER=history_smoke
export GW_HISTORY_PILOT_PASSWORD="$(openssl rand -hex 24)"
unset GW_HISTORY_RUN_REAL_PILOT
# Specifying the loopback address keeps this disposable database local only.
docker run --rm -d --name "$container" -p 127.0.0.1::5432 \
  -e POSTGRES_USER="$GW_HISTORY_PILOT_USER" -e POSTGRES_PASSWORD="$GW_HISTORY_PILOT_PASSWORD" \
  -e POSTGRES_DB=history_schema postgres:16-alpine >/dev/null
trap 'docker stop "$container" >/dev/null 2>&1 || true; unset GW_HISTORY_PILOT_PASSWORD GW_HISTORY_PILOT_USER GW_HISTORY_PILOT_JDBC' EXIT
for attempt in $(seq 1 45); do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U "$GW_HISTORY_PILOT_USER" -d history_schema >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$container" pg_isready -h 127.0.0.1 -U "$GW_HISTORY_PILOT_USER" -d history_schema
port="$(docker port "$container" 5432/tcp | awk -F: 'NR==1 {print $NF}')"
export GW_HISTORY_PILOT_JDBC="jdbc:postgresql://127.0.0.1:$port/history_schema"
./gradlew test --no-daemon --rerun-tasks --tests '*ExchangeStagingPilotTest.schemaAndSecurityGate'

docker exec "$container" createdb -U "$GW_HISTORY_PILOT_USER" history_full_migrations
export GW_HISTORY_PILOT_JDBC="jdbc:postgresql://127.0.0.1:$port/history_full_migrations"
./gradlew test --no-daemon --rerun-tasks --tests '*ExchangeStagingPilotTest.fullFlywayGate'
echo 'PASS: real PostgreSQL staging schema and complete Flyway migration sequence'
