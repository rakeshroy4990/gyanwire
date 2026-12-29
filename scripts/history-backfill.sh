#!/usr/bin/env bash
# Bounded, local file-only archive importer. No cloud deployment, no HTTP fetching.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
source_dir='Historical Data'
sessions=30
from=''
to=''
mode=''
usage() { echo "Usage: $0 --source-dir DIR --sessions 1..30 [--from YYYY-MM-DD] [--to YYYY-MM-DD] --plan|--apply"; }
while [[ $# -gt 0 ]]; do
  case "$1" in
    --source-dir|--sessions|--from|--to)
      [[ $# -ge 2 && "$2" != --* ]] || { usage >&2; exit 2; }
      case "$1" in --source-dir) source_dir="$2";; --sessions) sessions="$2";; --from) from="$2";; --to) to="$2";; esac; shift 2;;
    --plan|--apply) [[ -z "$mode" ]] || { usage >&2; exit 2; }; mode="$1"; shift;;
    --help|-h) usage; exit 0;;
    *) usage >&2; exit 2;;
  esac
done
[[ -n "$mode" && "$sessions" =~ ^[1-9][0-9]?$ && "$sessions" -le 30 ]] || { usage >&2; exit 2; }
[[ -d "$source_dir" ]] || { echo "Missing source directory: $source_dir" >&2; exit 1; }
source_dir="$(cd "$source_dir" && pwd -P)"
cd gyanwire-server
if [[ "$mode" == --apply ]]; then
  echo 'APPLY: confirm all selected original files are authorized for private cloud retention. Writes go to shared PostgreSQL/GCS, not a disposable database.'
  GW_HISTORY_LOCAL_APPLY=true GW_HISTORY_LOCAL_MIRROR="$source_dir" GW_HISTORY_BATCH_SESSIONS="$sessions" GW_HISTORY_BATCH_FROM="$from" GW_HISTORY_BATCH_TO="$to" \
    ./gradlew --no-daemon historyLocal --args='mirror-apply'
else
  GW_HISTORY_LOCAL_APPLY=false GW_HISTORY_LOCAL_MIRROR="$source_dir" GW_HISTORY_BATCH_SESSIONS="$sessions" GW_HISTORY_BATCH_FROM="$from" GW_HISTORY_BATCH_TO="$to" \
    ./gradlew --no-daemon historyLocal --args='mirror-plan'
fi
