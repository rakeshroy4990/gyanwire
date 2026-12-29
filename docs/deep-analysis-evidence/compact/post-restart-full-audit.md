# Full post-restart coverage gate — 29 December 2026

Latest restart confirmed in authenticated browser: NMDC NSE displayed "Own P/B history — 0 prior months recorded". Actual historical scoring is not yet possible from newly collected observations. The new annual ratio fallback did not appear in any of the 100 first-pass health headline observations; previously fetched provider snapshots are still governed by normal cache expiry.

[Full fixed 100-stock audit](post-restart-full-audit.csv) uses the same sample of 25 stocks per cohort from the original exchange-session snapshot. All exact ticker + venue selections matched. Timings are click-to-first matching verdict; peer rows are observed after any visible peer-loading state completed or the bounded wait elapsed. They are mixed-cache timings, not a controlled cold/warm benchmark.

| Cohort | Match | Growth row / scored | Health row / scored | Valuation row / scored | Price/risk row / scored | Peer row / scored | Indicative analyst comparison | p50 / p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| NSE-only | 25 | 25 / 19 | 25 / 14 | 25 / 3 | 25 / 25 | 21 / 4 | 0 | 1951 / 2481 |
| BSE-only | 25 | 24 / 16 | 23 / 14 | 25 / 0 | 25 / 24 | 21 / 0 | 0 | 2257 / 5394 |
| Dual, NSE | 25 | 25 / 23 | 25 / 16 | 25 / 6 | 25 / 25 | 21 / 1 | 4 | 1955 / 7100 |
| Dual, BSE | 25 | 24 / 22 | 25 / 15 | 25 / 3 | 25 / 25 | 20 / 4 | 3 | 1959 / 2705 |
| Total | 100 | 98 / 80 | 98 / 59 | 100 / 12 | 100 / 99 | 83 / 9 | 7 | 1959 / 2988 |

Initial post-restart evidence row counts: growth 98, health 46, valuation 53, price/risk 100. The subsequent 99-health-row intermediate audit declined by one (BETALA); two health rows are missing now (BETALA, PBAINFRA), two growth rows missing (ACIIN, TNTELE). PBAINFRA explicitly blocks price actions because of archive gaps. The audit measures rendered evidence, not independent verification of data accuracy. "Valuation row" includes explicitly unscored or nonmeaningful multiples; 12 comparable valuation scores is the more meaningful depth measure. Only seven indicative analyst comparisons were visible; none is independently established dated aggregate consensus. One outlook was loading during capture. Eight selected listings used only one month of history and one had no period, so the history gap remains real even though the price/risk row renders.

## Additional implementation arising from the audit

- BSE-only valuation scores were 0/25. The previous peer cache query deliberately excluded BSE-prefixed entries. A separate bounded (30 rows), recent, exact directory-identity join now recovers cached BSE-only peer snapshots. It reuses V69's index and does not call a new provider or fabricate an ISIN. Excludes suspended/delisted records and issuers already listed on NSE EQ. The existing same-source, fiscal-period, observation-day, distinct-issuer and positive-multiple rules still apply. The new valuation-only peers are excluded from legacy peer medians, standing and growth ranks. This is a widening of the candidate pool, not a guarantee of scores.
- Trend-only extrapolation sometimes produced extreme values (PERVASIVE +4214.8%; ten of the 56 visible trend-only rows exceeded the new reliability guard). Do not clamp the numeric output or overwrite actual historical returns. Withhold the uncalibrated forward number when implied price is below half or above double, preserve history and stress details, and show the compact "Unreliable trend · Extreme extrapolation · Review history" row. This conservative display guard is a policy, not a statistical confidence interval. Eligible analyst comparisons remain unchanged.
- Live frontend retested PERVASIVE: the extreme percentage disappeared and the collapsed row and expanded explanation were verified. Original masked HDFCBANK BSE selection restored.

## Verification and remaining gates
- 1,091 client tests in 126 files passed; 709 Java tests passed, 10 skipped, using local JUnit harness. Production build and git diff --check passed. New tests cover exact BSE cache identity, bounded query, same-issuer exclusion, no extra provider call, separation from legacy scores, extreme log-linear extrapolation, and preservation of analyst priority.
- First full 100-stock acceptance audit completed; source/adjusted-history validation, controlled cold/warm request counts and timing comparison, and the official active-listing census are not established.
- The new BSE peer backend requires activation; after restart run only the 25 BSE-only cohort and compare scores and latency, rather than rerunning the entire 100 just to test this change. No V70 migration required.
- Read-only DB probe still failed with SQLState 08001. DB query plan, shared inventory/staging backfill, and standalone automated Chromium tests remain unverified. No production imports were made. Historical valuation still needs six genuine prior monthly observations; analyst targets need legitimate dated coverage and verified history requires the archive/import pipeline.
