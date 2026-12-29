# Deep Analysis implementation and verification

28 December 2026 · Local implementation · Release checks still open

## Signed-in observations

HDFCBANK, same route, analysis region only. Coordinates are measured from the top of the document at normal zoom. Measurements preceded the final requested-versus-used period wording change.

| Viewport | Previous height | Compact height | Verdict bottom | Visible rows confirmed |
|---|---:|---:|---:|---|
| 1440 × 900 | 8,104 px | 754 px | 672 px | Third ends at 828 px |
| 709 × 828 | 10,065 px | 982 px | 548 px | First ends at 644 px |
| 390 × 844 | 14,880 px | 1,122 px | 667 px | First ends at 762 px |

At 320 × 720 the page had no horizontal overflow. Desktop text fell from roughly 1,894 to 184 visible words including controls and warnings. Live timings and data can change. No signed-in screenshots containing private data were saved.

| Search | What the UI showed during inspection |
|---|---|
| HDFCBANK | Decision and first rows visible, plan details accessible |
| OLECTRA | Five market checks, incomplete company assessment, trend distinguished from undated analyst data |
| WALCHANNAG | Partial growth at 25% coverage, available revenue evidence retained |
| ADVANIHOTR on BSE | Five of six required checks, provisional growth at 75% coverage |
| BOMDYEING | Partial growth at 45% coverage without a conflicting strong label |

These observations cover the local UI. The running Java service was not restarted. Server changes were verified separately in tests.

## Signed-in audit of 100 stocks

[stock-audit.csv](stock-audit.csv) records both passes. Generate the same ordered sample with `python3 scripts/deep-analysis-sample.py` from the project root. Each pass selected the ticker and venue through the UI and waited for the matching verdict. All 100 displayed a price and risk row on both passes. Three repeat searches needed a retry, including one explicit rate-limit response.

| Observed on 23 Dec 2026 | Matched | Growth scored | Growth partial | Health row | Valuation before → after | First p50 / p95 ms | Repeat p50 / p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| NSE only | 25 | 19 | 6 | 12 | 0 → 12 | 3083 / 8405 | 1114 / 1399 |
| BSE only | 25 | 0 | 0 | 0 | 0 → 0 | 1948 / 2681 | 1219 / 1319 |
| Both, NSE selected | 25 | 23 | 2 | 10 | 1 → 10 | 3189 / 8300 | 1109 / 1314 |
| Both, BSE selected | 25 | 19 | 3 | 14 | 1 → 14 | 3082 / 5994 | 1322 / 1638 |
| Total | 100 | 61 | 11 | 36 | 2 → 36 | 2798 / 6947 | 1211 / 1532 |

- The 34 extra valuation rows display previously hidden provider observations. They remain unscored. CAMS was independently checked for the explanation, source date and keyboard focus restoration. Health rows include partial evidence. Scored growth includes provisional scores. No growth status changed across the paired searches.
- The BSE-only group plus RAYMOND, TNTELE and OMFREIGHT on BSE lacked visible growth. Both passes used the already running Java service. The new BSE provider code was tested with fixtures only. Live BSE results after server restart remain unknown.
- Seed 20261228, four groups of 25 distinct ISINs from the two daily exchange files. Membership refers to trades observed in those files, not official exclusivity or current active status. Excludes the fixed cases. No private account data was saved.
- Timing covers the successful selection click to matching summary, including browser automation overhead. Search typing, failed attempts and later peer, forecast and payout loading are excluded. Repeated lookups may hit caches. These are descriptive samples, not a controlled speed comparison. Row counts cannot certify adjustment quality, filing dates, peer or analyst coverage, or matched ISINs in API responses.

## Verification

- Client suite passed 1,041 tests across 122 files. Production build and git diff --check passed.
- Java suite passed 695 tests with 10 skipped and zero failures. The Gradle wrapper lock was unwritable. Local verification used javac, cached dependencies, the Byte Buddy agent and JUnit Platform. The temporary runner is outside the repo.
- Playwright discovered 68 tests including 12 new compact cases. Older layout-specific cases explicitly exercise the classic fallback. Browser launch failed under macOS sandbox permissions and binding a new Vite port was denied. Firefox aborted and WebKit timed out. The signed-in browser checks above ran separately. Discovery does not establish a passing browser suite.
- The read-only database probe failed with SQLState 08001. The offline sample tests storage of known raw prices from one session. A separate test published both actual files to temporary Parquet and compared price and volume through a fresh HistoryLake reader. Docker was unavailable. It cannot estimate the fraction of active issuers with usable research or prove production backfill safety.

## Reproduce on a development machine

Run from the repository root with the local mirror available. Use the standard server runner in a writable Gradle environment.

```sh
npm run test:client
export GW_COMPACT_MIRROR="$PWD/Historical Data"
(cd gyanwire-server && ./gradlew test)
npm run build
git diff --check
UI_PORT=5198 npm run dev:client
# In a second terminal
PLAYWRIGHT_BASE_URL=http://localhost:5198 npm run test:e2e -- 'deep-analysis-.*[.]spec[.]js' --workers=1 --retries=0
```

## Before release

1. Verify the new response against a restarted development service. Run the browser suite, review screenshots and test keyboard navigation and privacy with fixtures.
2. Repeat the attached sample with the new server. Separately use a read-only directory and catalog snapshot for the fixed cases and 100 confirmed active issuers in the plan, including both venues. Record missing fields, first failing stages, usable financials, adjusted history, peers and dated analyst data. Measure cold and warm request counts and p50/p95 on identical samples.
3. Confirm live BSE response identity and dated fundamentals. The new lookup uses the existing Yahoo provider and is separate from an official BSE filing feed, which remains unverified. Stage confirmed gaps with the existing importer twice and compare duplicates and action adjustments. No production import was performed.
4. Roll out additive server metadata first. Use ?layout=classic for a per-page comparison or rebuild with VITE_COMPACT_ANALYSIS=false to revert the UI. Keep the fallback through acceptance.

## Step evidence

- [01.md](01.md) · Freeze the baseline
- [02.md](02.md) · Switch listings safely
- [03.md](03.md) · Separate research from trade eligibility
- [04.md](04.md) · Summarize evidence
- [05.md](05.md) · Compact the default screen
- [06.md](06.md) · Keep details accessible
- [07.md](07.md) · Report missing evidence
- [08.md](08.md) · Recover verified annual data
- [09.md](09.md) · Check repeat imports
- [10.md](10.md) · Keep other tools reachable
- [11.md](11.md) · Check release readiness

## Post-restart verification — 29 December 2026

User restarted the server and signed in. Repeated the exact 100 ticker/venue selections through the live picker with privacy masking enabled. [post-restart-audit.csv](post-restart-audit.csv) records the first successful selection timings and visible row availability.

| Observed session group | Matches | Growth available | Growth scored | Health row | Valuation row | Price/risk row |
|---|---:|---:|---:|---:|---:|---:|
| NSE only | 25 | 25 | 19 | 12 | 13 | 25 |
| BSE only | 25 | 24 | 16 | 10 | 15 | 25 |
| Both, NSE | 25 | 25 | 23 | 10 | 10 | 25 |
| Both, BSE | 25 | 24 | 22 | 14 | 15 | 25 |
| Total | 100 | 98 | 80 | 46 | 53 | 100 |

Previous repeat pass: growth 72, scored growth 61, health 36, valuation 36, price/risk 100. ACIIN and TNTELE still have no usable growth row. Both were selected again and showed explicit missing-data reasons. RAYMOND and OMFREIGHT now show growth. Scores include provisional provider observations and the row counts include partial or unscored evidence. These are coverage checks, not verification of the accuracy of each underlying financial observation. The sample was derived from a single exchange session, not an official active-listing census.

The BSE-only lookup is now demonstrated through the running app. No shared historical import was executed. The read-only PostgreSQL probe still fails with SQLState 08001 from the shell, even though authenticated app reads work. The Playwright smoke test still fails at Chromium startup with macOS MachPortRendezvous permission denied. Remaining checks are the shared database inventory/backfill, the standalone browser suite, missing financial sources and deeper source/adjustment validation. The app was restored to HDFCBANK BSE with values masked.
