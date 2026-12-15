# DuckDB Lakehouse & Quant Engine — Operational Runbooks

## 1. Historical EOD Backfill & Rerun Procedure
1. Verify NSE `trading_calendar` contains any ad-hoc holiday or special session (Muhurat / Budget Day).
2. Run Cloud Run Job (`APP_RUNTIME_MODE=job`) or local combined mode:
   - Local: `POST /api/analytics/jobs/backfill?years=10` (or CLI `--job=backfill_10y`).
   - Cloud: `gcloud run jobs execute gyanwire-quant-job --region=asia-south1 --update-env-vars=QUANT_JOB_NAME=backfill_10y`.
3. Every run writes a new immutable version (`v<N+1>`) to GCS via the GCS SDK (`GcsLakeStorage.publishImmutable`), computes SHA-256, and atomically flips `lake_datasets.active_uri` in Postgres.
4. Rollback: update `lake_datasets.active_uri` back to `v<N>` (immutable Parquet objects are retained for 30 days).

## 2. Corporate-Action & Security-Master Revision Runbook
1. Inspect open `UNEXPLAINED_JUMP_GT_35PCT` rows in `data_quality_issues`.
2. Insert verified split/bonus/demerger row into `corporate_actions` (`effective_date`, `ex_date`, `ratio_num`, `ratio_den`, `source`).
3. Re-run `backfill_10y` to recompute `split_adj_close` and `tr_adj_close` while leaving `raw_open/high/low/close` immutable.
4. Re-run `detectUnexplainedPriceJumps`; mark resolved `data_quality_issues.status = 'RESOLVED'`.

## 3. DPDP Right-to-Erasure & HMAC Pepper Rotation Runbook
- **User Erasure**: `DELETE /api/analytics/privacy/erase` calls `McpLakeIngestionService.eraseUserDataDpdp(userId)`:
  1. Deletes per-user wrapped DEK from `user_encryption_keys` (instant cryptographic shredding of archived Bronze).
  2. Deletes Postgres `mcp_capture_events`, `mcp_holdings_ops`, `user_analytics_consent`, `tickertape_snapshots`, and user-scoped `llm_calls`.
  3. Dispatches Job compaction to rewrite `silver/mcp_history.parquet` excluding the erased `user_key_hash`.
- **HMAC Pepper Rotation**:
  1. Add new secret version to Secret Manager (`QUANT_HMAC_PEPPER`, increment `QUANT_HMAC_PEPPER_VERSION`).
  2. Run `rekey_pepper` Job to re-hash `user_key_hash` across Postgres tables and rewrite `silver/mcp_history.parquet`.
  3. Retire old pepper version after validation.

## 4. Daily 19:00–21:00 IST Readiness Poller
- Cloud Scheduler invokes the readiness poller every 15 minutes between 19:00 and 21:00 IST (`Asia/Kolkata`).
- `ReadinessPollerService` checks `trading_calendar`, acquires Postgres advisory lock `gyanwire:quant:eod-readiness-poller`, and dispatches `daily_eod_pipeline` once per trading day.
