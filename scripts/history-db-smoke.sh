#!/usr/bin/env bash
# Targeted schema validation against a new, disposable PostgreSQL 15+ database.
set -euo pipefail
cd "$(dirname "$0")/../gyanwire-server"

printf '%s\n' 'Use an isolated staging database with an empty public schema. Do not use the Gyanwire production database.'
read -r -p 'Staging JDBC URL (no user/password): ' GW_HISTORY_PILOT_JDBC
if [[ "$GW_HISTORY_PILOT_JDBC" != jdbc:postgresql:* || "$GW_HISTORY_PILOT_JDBC" == *password=* || "$GW_HISTORY_PILOT_JDBC" == *user=* ]]; then
  printf '%s\n' 'A jdbc:postgresql: URL with separate credentials is required.' >&2
  exit 1
fi
read -r -p 'Staging database username: ' GW_HISTORY_PILOT_USER
read -r -s -p 'Staging database password: ' GW_HISTORY_PILOT_PASSWORD
printf '\n'
read -r -p 'Confirm this is a new disposable staging database (type staging): ' confirmation
[[ "$confirmation" == staging ]] || exit 1
export GW_HISTORY_PILOT_JDBC GW_HISTORY_PILOT_USER GW_HISTORY_PILOT_PASSWORD
trap 'unset GW_HISTORY_PILOT_JDBC GW_HISTORY_PILOT_USER GW_HISTORY_PILOT_PASSWORD' EXIT
# Prevent the genuine archive pilot from running in this gate.
unset GW_HISTORY_RUN_REAL_PILOT
./gradlew test --no-daemon --rerun-tasks --tests '*ExchangeStagingPilotTest.schemaAndSecurityGate'
