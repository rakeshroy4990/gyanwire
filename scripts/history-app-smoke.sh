#!/usr/bin/env bash
# One-time staging validation of the actual Java GCS SDK and DuckDB code.
set -euo pipefail
cd "$(dirname "$0")/.."
project=gyanwire
region=asia-south1
bucket=gyanwire-analytics-lake-staging-1023853361537
job=gyanwire-history-app-smoke
identity=1023853361537-compute@developer.gserviceaccount.com
tag="smoke-$(date -u +%Y%m%d%H%M%S)"
image="$region-docker.pkg.dev/$project/gyanwire/gyanwire-history-smoke:$tag"

# Send only build inputs. Do not upload local archives, .env files, or datasets.
context="$(mktemp -d)"
trap 'rm -rf "$context"' EXIT
mkdir -p "$context/gyanwire-server/src"
cp cloudbuild.history-smoke.yaml Dockerfile.history-smoke "$context/"
cp gyanwire-server/build.gradle gyanwire-server/settings.gradle gyanwire-server/gradlew "$context/gyanwire-server/"
cp -R gyanwire-server/gradle "$context/gyanwire-server/"
cp -R gyanwire-server/src/main "$context/gyanwire-server/src/"

# Build a separate image, with no production Cloud Run deploy step.
gcloud builds submit --project="$project" --config="$context/cloudbuild.history-smoke.yaml" \
  --substitutions="_TAG=$tag" "$context"

gcloud run jobs deploy "$job" --project="$project" --region="$region" \
  --image="$image" --service-account="$identity" \
  --tasks=1 --parallelism=1 --max-retries=0 --cpu=1 --memory=2Gi --task-timeout=180s \
  --add-volume="mount-path=/mnt/lake,type=cloud-storage,bucket=$bucket,readonly=true" \
  --set-env-vars="DUCKDB_LAKE_GCS_BUCKET=$bucket" \
  --command=java \
  --args='-XX:MaxRAMPercentage=45.0,-Dloader.main=com.gyanwire.analytics.history.HistoryGcsSmokeMain,-cp,/app/app.jar,org.springframework.boot.loader.launch.PropertiesLauncher'

gcloud run jobs execute "$job" --project="$project" --region="$region" --wait

gcloud storage ls "gs://$bucket/silver/exchange/SMOKE/2000/"
