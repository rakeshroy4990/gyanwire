# Scoring and peer discovery follow-up — 29 Dec 2026

## Implementation
- Add display-only provisional financial health score requiring an independent profitability and risk measure with dated evidence. Take the weakest corroborated pair; cap the score when either measure is weak. Sector-specific restrictions apply, including abstention for ambiguous capital-market finance businesses. Insufficient evidence stays unscored. The new research score is not consumed by the overall rating, execution price, trade eligibility or position sizing.
- Extend research-only model coverage for explicitly classified industrial industries; let actual provider taxonomy replace directory placeholders.
- Add a peer-relative valuation score requiring at least three distinct same-industry, same-model peers with positive, same-source, same-period and same-observation-date multiples. Use explicit trailing P/E, P/B, or P/EV as applicable; refuse ambiguous generic P/E, negative earnings/book and duplicate issuers. Label peer discount/premium rather than fair value; no target prices.
- Add indexed cache discovery for exact-industry snapshots independent of historical price availability. BSE-only selections read the qualified BSE identity cache and never use the bare NSE ticker for selected-issuer facts. Existing capped provider-fetch path retained. Migration V69 adds a partial taxonomy index.
- Preserve provider-specific valuation evidence when combining peers with published filings; no fabricated filing dates.
- Missing data explanations in expanded sections. Deduplicate research checks for the same metric.

## Live verification
User restarted server before this iteration. The page and HDFCBANK loaded; PBAINFRA still had no current quote or financial-health evidence. After implementing the final frontend, tested 18 previously unscored/partial stocks in a targeted NSE/BSE sample (not a random or full-universe audit). All loaded; 12/18 had a provisional health score, 6/18 remained partial or unscored. Valuation score 0/18. No trade actions performed. HDFCBANK control retained its existing financial health 81/100, valuation 48/100 and peer score 79/100. TCFCFINQ is correctly partial after the ambiguous finance guard. Expanded NMDC health evidence showed the methodology, original source, dates and exclusion from trade decisions.

Per-stock observations: scoring-followup.csv. These scores are UI test results, not independently verified stock recommendations.

## Tests and release gates
- Frontend: 1,073 passed across 124 files.
- Java: 701 passed, 10 skipped, no failures, via local cached dependencies and JUnit compilation harness.
- Production frontend build: passed. git diff --check: passed.
- Read-only live DB connectivity: SQLState 08001. Migration V69 and new Java discovery code have not been executed against the running server. No database imports or migration applied manually.

## Next
1. Restart Java backend with Flyway V69 and verify cache peer discovery (database connectivity, query plan, NSE and BSE paths) and score coverage using the identical 18-stock sample and original 100-stock cohort.
2. Backfill source-verified taxonomy and same-date comparable multiples for companies that remain unscored; retain bounded provider fetching.
3. Add a historical valuation source based on publication-dated earnings/book values and appropriately adjusted historical prices. Current peer-relative scoring does not replace historical valuation.
4. Improve missing health risk fields and PBAINFRA only where credible data exists. Never force a score merely to reach a coverage target.
