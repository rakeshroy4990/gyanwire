#!/usr/bin/env bash
# Validate shared PostgreSQL + GCS with local Java SDK and embedded DuckDB. No deploy, scheduler or writes.
set -euo pipefail
cd "$(dirname "$0")/../gyanwire-server"
if [[ "${1:-}" == --fresh ]]; then
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  GW_HISTORY_FRESH_CACHE="$work" ./gradlew --no-daemon historyLocal --args='validate'
elif [[ $# == 0 ]]; then
  ./gradlew --no-daemon historyLocal --args='validate'
else
  echo "Usage: $0 [--fresh]" >&2; exit 2
fi
