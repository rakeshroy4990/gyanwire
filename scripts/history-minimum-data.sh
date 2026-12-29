#!/usr/bin/env bash
# Controlled local one-day bootstrap from the supplied, locally validated BhavCopy files.
# --apply explicitly confirms private cloud retention and use are authorized.
set -euo pipefail
cd "$(dirname "$0")/.."
mode="${1:---plan}"
[[ "$mode" == --plan || "$mode" == --apply ]] || { echo "Usage: $0 --plan|--apply" >&2; exit 2; }
day=2026-12-23
nse=BhavCopy_NSE_CM_0_0_0_20261223_F_0000.csv.zip
bse=BhavCopy_BSE_CM_0_0_0_20261223_F_0000.CSV
check() {
  local file="$1" expected="$2" actual
  [[ -f "$file" ]] || { echo "Missing source: $file" >&2; exit 1; }
  actual=$(shasum -a 256 "$file" | awk '{print $1}')
  [[ "$actual" == "$expected" ]] || { echo "SHA-256 mismatch: $file" >&2; exit 1; }
  echo "MATCH $file ($actual)"
}
nse_sha=87143fed8d1f0cfdc44fe97ddb7cc4d231dd5696ee14af0c7dbf75589e0a197f
bse_sha=74ea72b8550a45f77f92e59b9cb71d7c5ef626cf573936b30948c355f8e6f356
check "Historical Data/$nse" "$nse_sha"
check "Historical Data/$bse" "$bse_sha"
echo 'Expected production baseline: NSE 3,112 + BSE 4,669 = 7,781 records; one session per venue.'
if [[ "$mode" == --plan ]]; then
  echo 'Read-only plan: no files uploaded or records changed. --apply confirms authorized cloud use of both files.'
  exit 0
fi
# This is a local run, but the DB and GCS are shared with cloud. Publication is visible to both.
# First verify the actual shared catalog and GCS files using the local DuckDB engine.
bash scripts/history-local-validate.sh
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/NSE" "$work/BSE"
cp "Historical Data/$nse" "$work/NSE/$nse"
cp "Historical Data/$bse" "$work/BSE/$bse"
# The worker reads only these local files; no HTTP download, Cloud Build or Cloud Run execution.
# No staging input objects in GCS: the SDK publishes the immutable raw and Parquet outputs directly.
(
  cd gyanwire-server
  GW_HISTORY_LOCAL_APPLY=true GW_HISTORY_LOCAL_MIRROR="$work" \
    ./gradlew --no-daemon historyLocal --args="pilot $day 2"
)
echo 'Local pilot completed; checking shared database coverage.'
bash scripts/history-db-status.sh --pilot-check
bash scripts/history-db-status.sh
