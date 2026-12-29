#!/usr/bin/env bash
# Run the deployed historical worker in read-only catalog validation mode.
set -euo pipefail
project="${GCP_PROJECT:-gyanwire}"
region="${GCP_REGION:-asia-south1}"
job="${HISTORY_JOB:-gyanwire-history-ingest}"
gcloud run jobs execute "$job" \
  --project="$project" --region="$region" --wait \
  --args='-XX:MaxRAMPercentage=45.0,-Dloader.main=com.gyanwire.analytics.history.HistoryIngestionMain,-cp,/app/app.jar,org.springframework.boot.loader.launch.PropertiesLauncher,validate'
echo 'PASS: Cloud Run production lake validation completed.'
