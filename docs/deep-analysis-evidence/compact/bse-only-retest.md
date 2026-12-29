# Post-restart BSE-only gate — 29 Dec 2026

The same 25 BSE-only symbols from the full 100-stock audit were selected on their exact BSE venue. The [per-stock results](bse-only-retest.csv) record first-selection timing and visible score/row availability. All 25 resolved.

| Measure | Prior | After BSE cache lookup |
|---|---:|---:|
| Correct selection | 25 | 25 |
| Valuation rows | 25 | 25 |
| Eligible valuation score | 0 | 3 |
| Health rows | 23 | 23 |
| Health scores | 14 | 14 |
| Peer standing rows | 21 | 21 |
| Selection p50 (ms) | 2257 | 1642 |
| Selection p95 (ms) | 5394 | 4900 |

These are mixed-cache browser observations; the timings are not a controlled performance benchmark. KANSHST, KAJARIR and SPICELOUNG now have eligible provisional peer multiple scores. KANSHST expanded chart explicitly displayed MAHSEAMLES, SHYAMCENT and exact BSE-only KAJARIR, with 0.94x vs 0.61x median, Yahoo Finance, reporting period 2026-09-30 and observation date 2026-12-29. This confirms the BSE-only candidate path is active. No change to the three-peer gate or existing legacy trade/rating logic. The remaining 22 do not have sufficient comparable valuation evidence; 25 valuation rows is not 25 scored ratings.

## Additional frontend improvement

An unscored valuation now shows the actual eligible peer count once lookup finishes (e.g. 0/3 peers · Review). No false zero on loading, idle or failure. If the multiple basis or classification is the blocker, the action points to the respective check. Details remain collapsed by default. MEHUL live verification displayed 0/3 peers · Review; existing masked HDFCBANK BSE view restored. 1,092 frontend tests (126 files) and production build passed, diff check clean. Backend unchanged during this retest; previously verified 709 Java tests passed/10 skipped. No restart or additional migration required.

## Remaining priorities

1. Expand trustworthy comparable data for the 22 unscored BSE issuers. Accurate fiscal period, provider observation day and three distinct industry peers still required. The rest of the 100-stock sample was not retested in this pass.
2. Analyst data: inspect venue-aware issuer identification and source availability. Current HoldingBriefService uses NSE stockanalysis and Moneycontrol ex=N paths; this is a BSE coverage limitation, not evidence that a BSE issuer has unpublished targets. Existing individual reported notes are separate from aggregate scores. Do not infer a date from retrieval or fabricate analyst targets.
3. Direct database access, query-plan confirmation, source/adjustment validation and the shared historical backfill are blocked from this environment (last probe SQLState 08001). Monthly own-history valuation requires six genuine prior observed months. No new migration or production write is authorized here.
