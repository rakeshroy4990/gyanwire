# Phase 0 — Data Feasibility, Vendor Quotes & Legal Gate Checklist

Status: Active Gate Tracker (Frozen v3 Plan)

## 1. Technical Feasibility Checks (2-Week Spike)

| Check ID | Dataset / Capability | Pass Threshold | Owner | Target Date | Status | Fallback Ladder |
| --- | --- | --- | --- | --- | --- | --- |
| P0-01 | Commercial Data Licensing | Written redistribution clearance for all user-facing price/index/fundamental feeds | Founder / Legal | Pre-Phase 1b | Pending | Purchase licensed vendor feed OR restrict external UI to BYO CSV/JSON + user MCP data |
| P0-02 | Corporate Actions & Security Master | >=10Y splits, bonuses, demergers, dividends, ISIN/symbol history; 0 unexplained `|raw_ret| > 35%` on NIFTY 500 | Data Eng | Week 1 | Probe Ready | Quarantine affected securities in `data_quality_issues` |
| P0-03 | Macro & Sector Indices | >=10Y daily NIFTY 500 TRI, India VIX, 10Y G-Sec, USDINR, FII/DII, adv/dec, NSE Sector Indices | Data Eng | Week 1 | Probe Ready | Re-normalize available regime components; construct `SYNTHETIC_SECTOR_INDEX` |
| P0-04 | PIT Fundamentals + Vintages | >=10Y SEBI LODR Q (P&L) + HY (Sep/Mar BS/CF) + FY + quarterly shareholding with `filed_at` & `knowledge_at` (>=90% NIFTY 500) | Quant / Data | Week 2 | Quotes Needed | Ship price-only analytics + technical baseline + current-snapshot screener; block historical fundamental backtests |
| P0-05 | Survivorship-Free Universe | >=10Y historical NIFTY 50/500 constituents + delisted OHLCV + delisting recovery sample | Quant / Data | Week 2 | Quotes Needed | Research backtests carry non-dismissible `SURVIVOR-BIASED — RESEARCH ONLY` watermark |
| P0-06 | Historical Price Bands & ASM/GSM | >=5Y (10Y target) per-stock 2/5/10/20% bands & surveillance stages | Data Eng | Week 2 | Pending | Tag pre-archive years `surveillance_coverage='unknown'`; flat-bar OHLC `proxy_circuit=true` |
| P0-07 | Earnings / Board-Meeting Calendar | >=5Y NSE/BSE quarterly results board-meeting intimation dates | Data Eng | Week 2 | Pending | Disable historical pre-earnings blackout; live-only intimation warning |
| P0-08 | Cloud Run NSE Egress (`asia-south1`) | 5 consecutive market days of 200 OK Bhavcopy + MTO delivery downloads from Cloud Run | Infra | Week 1 | Local Probe: NSE 200 OK, BSE 403, Yahoo 429 on burst (validates Parquet lake + backoff need); Cloud Run test pending | Route EOD fetch via BSE Bhavcopy / static egress / external GCS mirror |
| P0-09 | DuckLake / Iceberg JDBC Maturity | Atomic multi-table commits stable on Java `duckdb_jdbc` | Backend | Week 1 | Evaluated -> V60 Postgres Manifest | Use Flyway `V60` PostgreSQL atomic manifest catalog (`lake_datasets`) |

## 2. Vendor Quote Tracker (One-Time Historical vs Monthly Run Cost)

| Vendor / Source | Scope Covered | One-Time Backfill Quote (INR) | Monthly Run Quote (INR) | Redistribution Rights | Decision |
| --- | --- | --- | --- | --- | --- |
| NSE Data & Analytics (NDS) | EOD Bhavcopy, MTO Delivery, Corporate Actions, Indices TRI, Constituents | TBD | TBD | Commercial license required | Requested |
| BSE Data | EOD Bhavcopy, XBRL Corporate Filings, Board Meetings | TBD | TBD | Commercial license required | Requested |
| CMIE Prowess / Licensed India Fundamental Vendor | 15-20Y PIT Quarterly/HY/FY Financials + Delisted Securities | TBD | TBD | Verify web redistribution clause | Requested |
| Yahoo Finance (Dev / Internal Only) | 10Y OHLCV + Dividends/Splits | 0 | 0 | **Non-commercial / No redistribution** | Local dev & Phase 0 probe only |

## 3. Parallel Long-Lead Legal & Regulatory Track

| Gate | Scope | Required Before | Flag / Guard | Status |
| --- | --- | --- | --- | --- |
| SEBI Gate A | Generic quantitative research: ranked "top screened opportunities", factor scores, daily market report, backtest lab | Phase 1b public release of ranked screens / daily report | `QUANT_GATE_A_ENABLED=false` (pre-Gate-A: raw charts, CSV/JSON pipelines, non-ranked analytics only) | Pending Counsel Review |
| SEBI Gate B | Personalized MCP portfolio diffs (`NEW_ENTRY / TRIM / EXIT` against user holdings) | Any personalized action UI | `QUANT_PERSONALIZED_DIFFS_ENABLED=false` (descriptive tax-lot LTCG & concentration diagnostics only) | Pending Counsel Review |
| DPDP Compliance | Broker storage consent, 24-month rolling retention, LLM provider DPA / zero-retention tier, erasure SLA (<=7 days) | Phase 1b MCP capture & Phase 4 RAG with holdings | `QUANT_LLM_HOLDINGS_DPA_READY=false` + per-user consent flag | Pending Counsel Review |

## 4. Operational Runbooks

### 4.1 Partial EOD Feed Failure
1. Readiness poller (`19:00-21:00 IST`, `Asia/Kolkata`) verifies Bhavcopy + MTO delivery presence and `row_count >= 95%` of 5-day trailing median.
2. If partial/missing, insert `PARTIAL_DEGRADED` into `data_quality_issues`, hold daily report generation, and retry every 15 minutes until `21:30 IST`.
3. Past `21:30 IST`, emit `MISSING_EOD_FEED` alert and preserve prior committed manifest version.

### 4.2 Idempotent Date-Range Reruns
1. Run `gyanwire-quant-job` (or local `--job=ingest`) with `--from=YYYY-MM-DD --to=YYYY-MM-DD --idempotency-key=<key>`.
2. Job writes immutable Parquet under new version prefix `v<N+1>/` and flips `lake_datasets.active_version` atomically inside a Postgres transaction guarded by `pg_try_advisory_lock`.

### 4.3 Late Corporate Actions & Data Revisions
1. Log discovered retroactive split/bonus/demerger/restatement in `corporate_actions` or `fundamentals_pit` (with new `knowledge_at` & `filing_version`).
2. Recompute affected `security_id` annual `silver/prices_daily` files and `silver/fundamentals_snapshot_pit`, then rebuild impacted `gold/features_daily` partitions under a new dataset `vintage` manifest version.
3. Prior `quant_backtest_runs` and `signal_ledger` rows remain bit-for-bit reproducible because they pin immutable manifest versions.
