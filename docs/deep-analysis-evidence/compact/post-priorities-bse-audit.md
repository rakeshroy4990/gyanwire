# Post-priorities live verification — 29 Dec 2026

Restart confirmed; authenticated UI sample and listing brief API were tested. Same 25 BSE-only issuers as the previous run.

| Metric | Previous | Current |
|---|---:|---:|
| Correct selection | 25/25 | 25/25 |
| Valuation rows | 25/25 | 25/25 |
| Eligible valuation scores | 3/25 | 3/25 |
| Health rows | 23/25 | 23/25 |
| Health scores | 14/25 | 14/25 |
| Peer rows | 21/25 | 21/25 |
| BSE-only verified analyst targets | Not previously measured by exact endpoint | 0/25 |
| Archived exchange sessions per venue | 1 | 1 |

Per-stock evidence: post-priorities-bse-audit.csv. KANSHST, KAJARIR and SPICELOUNG retain their prior scores, none gained or lost. DHVIJAFIN, SOLIDSTON and KARNAVATI have 2/3 eligible peers; SHARIKA, CHLLTD and 7TEC have 1/3. Other unscored issuers have zero peers or a multiple/classification blocker. No relaxation of the three-peer gate.

All 25 BSE listing brief responses carried correct symbol and BSE exchange, with researchStatus=identity_unavailable; no targets or notes were returned. This establishes a provider identity/coverage gap, not proof that the companies have no analyst research. HDFCBANK BSE positive control resolves the ISIN-linked NSE research with providerExchange=NSE and valid listing identity; an intentionally mismatched MEHUL listing ID returned an empty holdings array. Original masked HDFCBANK BSE view restored.

Timing: 24 measured selections (MEHUL initially inspected manually). Median 2,488 ms; nearest-rank p95 5,820 ms. Previously 1,642/4,900 ms, with different wait method/cache state; not a controlled benchmark. Investigate delay separately before claiming a performance pass.

Authenticated archive endpoint confirms 4,669 BSE and 3,112 NSE records, both covering only 2026-12-23. No failed/missing queued sessions. Historical backfill has not expanded.

## Remaining
- Obtain more verified peer observations/industry mappings, prioritize issuers at 2/3 then 1/3. The new bounded refresh has not improved scored coverage in the live sample.
- Inspect a permitted BSE research source or documented exact identifier mapping; do not relax identity verification or fabricate coverage.
- Acquire authorized additional archive dates, dry-run and ingest via the bounded backfill script; verify archive coverage and adjusted data.
- Repeat timing under matched cache/wait conditions. Do not mark release depth improvement complete.
