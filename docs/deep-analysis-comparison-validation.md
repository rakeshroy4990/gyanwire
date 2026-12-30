# Stock comparison validation

29 December 2026 · Local development build · Deep Analysis v1 · Risk policy v1

**Release decision** — comparison is available locally. Keep personal sizing disabled. Real walk-forward validation and an independent run of the stored Playwright suite are outstanding.

## Verification record

| Step | Automated coverage | Manual and in-app browser results |
|---|---|---|
| P0 · Load and select | 475 focused checks passed after resolving a shared-ISIN regression. Includes cancellation, isolated errors, three active loads, 10-name ceiling, venue conflict, missing portfolio and parity of plan fields on identical input. | Seeded HDFCBANK BSE. Selected CAMS NSE by keyboard, rejected CAMS BSE as a duplicate. Tested Escape, outside click, Clear, holdings, removal of a loading row and round trip to full analysis. |
| P1 · Rank | Included zero versus absent scores, ties, provisional and 60% boundary. | HDFCBANK / YESBANK, CAMS / CDSL, THERMAX / CUMMINSIND and HDFCBANK / OLECTRA. Seven simultaneous listings yielded three verified and four research-only results in this snapshot. Drawdown sorting preserved ranks. Checked source, multiple label and sheet dismissal. |
| P2 · Choose one | Checked missing/stale inputs, buy range, affordable lot, first tranche, blocked action, close scores and ties. | Live stale portfolio and over-cap positions yielded Wait. Removing a selection withheld the decision. Fixture chose BETA ahead of GAMMA despite ALPHA's higher score and explained the blocked position. |
| P3 · Allocate | 478 focused checks passed including the worked case and 250 deterministic variations of budget, lot, group limit and input order. | Exercised zero cash, ₹12,500.25 budget, impossible existing exposure, privacy and remasking. With a simulated ₹10 lakh base, ₹1 lakh budget and ₹100 reserve, BETA received 50 × ₹800 and GAMMA received 20 × ₹1,500. ₹29,900 remained. |
| P4 · Risk | 480 focused checks passed including correlated holdings, sector room, mismatched sessions, jumps, raw prices, common month and shock amounts. | HDFCBANK BSE / CAMS NSE had 30 shared sessions. CAMS / CDSL had 245 and correlation 0.66. Checked the monthly replay. The 40 other Kite holdings returned 37 usable histories. FORGEAUTO, SGBDE31III and SILVERBEES failed the coverage checks. Kept results basket-only. |
| P5 · Release | Full Vitest suite passed, 1,127 tests in 132 files. Feature-enabled production build passed to a temporary output directory. Git whitespace check passed. | At 360, 390, 768 and 1440 px the in-app browser completed the synthetic outage, retry, choose, split, loss limit and account reset flow without horizontal overflow. Also checked the live responsive page, risk profile change and restored privacy. |

The final focused suites are subsets of the full suite. Counts are not additive. E2E coverage used the in-app browser's Playwright locators and manual inspection. The separate Playwright CLI discovered 10 tests but Chromium could not register its Mach port in the execution sandbox. It stopped at browser startup. No assertion result is claimed for that CLI run.

The isolated development fixture at /__fixtures__/comparison.html supplies fictional analytics and a deterministic single-stock plan to the real comparison component. It has no connected account. The synthetic account switch remounts the component, not the real sign-in service. Three successful loads used nine requests plus one failed request. Changing modes, budget and risk allowance left the count at ten. A ₹10,000 maximum loss under a 20% shock limited purchases to ₹49,600 and scenario loss to ₹9,920. Charge reserve is an editable assumption, initially ₹150, not a broker fee quote.

## Release controls and limits

- Local development enables comparison unless VITE_STOCK_COMPARISON=false. Production requires VITE_STOCK_COMPARISON=true. The separate VITE_COMPARISON_PERSONAL_SIZING flag defaults off. No deployment or orders.
- Simulation covers selected holdings only. Set their quantities explicitly. Enter the sizing base separately from available cash. A supplied base does not imply knowledge of unlisted positions.
- Proposed policies include 30-minute quote retrieval and broker snapshot ages, a 60-minute market snapshot age, 0.1% of daily traded value, 25% sector and 20% correlated-group limits, correlation at least 0.75 and at least 126 aligned returns. A daily adjusted jump above 35% pauses sizing. None of these thresholds has been validated against historical investment outcomes.
- Personal checks use the market value of holdings as the sizing base. Unknown lot sizes, exposure gaps or stale data can block a purchase. Provider sector labels may differ from the business-type peer classification.
- For repeat checks run npm run test:client and npm run test:e2e -- deep-analysis-comparison against the running Vite development server. Build with VITE_STOCK_COMPARISON=true npm run build in a development checkout.

## Historical validation

Local files include cached price histories, current fundamentals snapshots and one staged date of NSE/BSE exchange archives. No matched history of publication-time decisions, investable universes including delisted names and subsequent total returns was verified. Today's ratings would introduce look-ahead bias. No historical investment performance claim is supported.

scripts/comparison-benchmark.mjs accepts a JSON array of non-overlapping windows. Each needs asOf, end, regime, budget, roundTripCosts, includesDelisted, group limits and rows. Each row needs a symbol, point-in-time rank, score, annualised volatility, price, lot, room, exclusion reasons, publishedAt, snapshotAt and a subsequent totalReturn in decimal units including delisting proceeds. Use the test in comparisonBenchmark.spec.js as a synthetic schema example. Validate the source universe independently before setting includesDelisted.

The harness compares the same cash, costs and constraints for score divided by volatility, equal weight and highest eligible score. It assumes independent new-money deployments liquidated at each window end, fixed round-trip costs when invested and zero return on cash. It reports period returns, idle cash, compound return, period-end drawdown, downside deviation, turnover and eligible coverage. Two synthetic tests covered rising, falling and flat windows, a complete delisting loss, rejection of future filings and missing delisting coverage. These tests verify mechanics only. Before activating personal sizing, evaluate real archived windows and review results by regime, including sensitivity to cash drag and thresholds.
