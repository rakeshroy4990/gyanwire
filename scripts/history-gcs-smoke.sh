#!/usr/bin/env bash
# Run from an authenticated local gcloud terminal. Creates only a staging
# validation job; no database access or production deployment.
set -euo pipefail

project=gyanwire
region=asia-south1
bucket=gyanwire-analytics-lake-staging-1023853361537
job=gyanwire-history-gcs-smoke
identity=1023853361537-compute@developer.gserviceaccount.com

# The quoted script runs inside Cloud Run, with the runtime service account.
# The execution name makes each output immutable and auditable.
probe='set -o pipefail
expected="Gyanwire storage validation"
test "$(cat /mnt/lake/healthcheck.txt)" = "$expected"
echo "PASS: mounted GCS read"
object="gs://$SMOKE_BUCKET/healthchecks/$CLOUD_RUN_EXECUTION.txt"
printf "%s\n" "$expected" > /tmp/gcs-smoke.txt
gcloud storage cp --quiet --if-generation-match=0 /tmp/gcs-smoke.txt "$object"
test "$(gcloud storage cat "$object")" = "$expected"
echo "PASS: runtime identity GCS write and read: $object"'

gcloud run jobs deploy "$job" \
  --project="$project" \
  --region="$region" \
  --image=gcr.io/google.com/cloudsdktool/google-cloud-cli:stable \
  --service-account="$identity" \
  --tasks=1 --parallelism=1 --max-retries=0 \
  --cpu=1 --memory=512Mi --task-timeout=180s \
  --add-volume="mount-path=/mnt/lake,type=cloud-storage,bucket=$bucket,readonly=true" \
  --set-env-vars="SMOKE_BUCKET=$bucket,CLOUDSDK_CORE_PROJECT=$project,CLOUDSDK_CORE_DISABLE_PROMPTS=true" \
  --command=/bin/bash --args="^@^-ceu@$probe"

gcloud run jobs execute "$job" --project="$project" --region="$region" --wait

gcloud storage ls "gs://$bucket/healthchecks/"
