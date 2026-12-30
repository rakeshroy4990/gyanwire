# Compare stocks and allocate new money

Feature plan for /share-market/kite/deep-analysis · Proposed design · 29 December 2026

## What the investor gets

Open **Compare** beside the current stock. Start with that stock selected, add any other supported listed equities from search or Kite holdings, and choose a question. Start with 2–10 companies per comparison as a performance limit, independent of sector, exchange or ownership. Keep the single-stock view unchanged. No orders or automatic selling.

| Question | First result | Supporting detail |
|---|---|---|
| Choose one | Best eligible purchase now, a close call, or Wait | Runner-up, decisive evidence, biggest risk, amount allowed and what could change the call |
| Rank all | Strongest to weakest verified Deep Analysis rating | Show buy status separately. Group limited evidence below the ranking with reasons |
| Split my money | Amount to invest now and cash left | Shares, price timestamp, estimated cost, before/after exposure, constraint and downside per stock |

Keep all three views on the same dated data. Switching tabs or editing the budget must not trigger fresh market requests. Show “Highest rated” and “Best fit for new money” together when they differ. Example copy using fictional data — “A ranks first at 86/100. You already hold 10% against its 9.5% target. B ranks second at 82/100 and is inside its buy range. B is the first choice for this investment.” Explain exclusions even when all candidates fail.

## Interaction design

1. Use the existing three-character autocomplete, holdings shortcuts and listing resolver. Show name, ticker, venue and Held badge. Support keyboard selection, Escape, outside click, removable chips, Clear and Back. Use ISIN to prevent counting the same equity twice across venues. Preserve the selected venue for pricing. Block ambiguous matches and allow correction.
2. Show editable ₹1,00,000, current risk profile and “Use Kite portfolio” or “Simulate”. Show available cash and sync time separately. Keep the existing analysis period distinct from the investor's intended holding period. Label the first release as long-term equity research. Do not imply a 1-year forecast supports a multi-year return claim.
3. Lead with a short answer, two quantified reasons, one counterargument and one condition to reconsider. Below it show ranked rows with score, evidence coverage, valuation, drawdown, current weight and decision. Expand any two rows for a head-to-head view with the exact figures, periods, sources and calculation. Open full analysis and return without losing selections.
4. Desktop uses pinned names and sortable metrics. Sorting never changes the official rank. Mobile uses a summary above stacked rows, a two-stock detail sheet and a sticky action bar. Keep prices and units visible. Use text plus icons for risk, accessible focus, screen-reader updates and the existing rupee privacy mode including tooltips and accessible text. Never put holdings or budget in URLs.
5. Load independently with per-stock retry. Mark incomplete results “3 of 5 analysed”. Withhold a final winner and allocation until failures are retried or explicitly removed. Show an as-of timestamp and refresh action. Invalidate stale answers on account, selection, price or holdings changes.

## Ranking and recommendation contract

- Extract a shared input builder from client/src/pages/tickertape/TickertapeDeepAnalysis.vue. Run client/src/utils/deepAnalysisPlan.js buildDeepAnalysisPlan with identical instrument, history, applicable score row, market regime, risk profile, holdings, issuer evidence, analyst and peer inputs. Use the verified verdict score, including a valid zero. Preserve a null score. Never scrape a rounded UI label.
- Keep the current 60% coverage floor and all stricter existing checks. Separate provisional provider scores, core/market research and insufficient evidence. Show available facts and the exact missing data. Never rank these alongside verified ratings or fund them. Do not manufacture confidence from a small peer set.
- Use deepAnalysisStanding.js rankStanding against each company's own eligible peers. The user's shortlist never replaces the industry cohort. Show peer count, direct versus related peers and coverage. Same-industry comparisons can show common metrics side by side. Across industries compare business-specific ratings with an explicit caveat about different underlying checks. Use bank asset quality and P/B versus industrial cash flow and leverage where available. Do not compare raw multiples across unrelated businesses.
- Rank verified scores descending. Share ranks for ties. For Choose one, filter on the final single-stock buy permission, current buy range, reliable price and history, portfolio constraints and affordability of one lot. Among eligible names prefer higher verified score. For equal scores prefer higher verified coverage then lower comparable downside. If unresolved show a tie. Flag a gap of two points or less as a close call pending validation. Show if just one stock has sufficient evidence.
- Derive reasons from actual checks and differences. Show growth, profitability, earnings quality, balance sheet, valuation versus own history and peers, ownership, trend, volatility, drawdown and liquidity where supported. Avoid counting these checks again as extra score bonuses. Keep dividends, dated analyst ranges and trend projections as context. Never use an undated target to unlock buying.

## Risk and allocation

**Data first.** Use verified, current, venue-matched prices and existing market-session checks. Reject suspended, delisted, conflicting, sample and stale inputs for buying. Require validated corporate-action adjustments before using return history. Flag suspicious jumps and mismatched dates. Never treat unavailable volatility, liquidity or correlation as zero risk.

**Portfolio basis.** In Kite mode use actual holdings and confirmed available equity cash from the same account snapshot. Limit spending to the lower of requested budget and usable cash. Do not add cash twice. Match the single-stock portfolio base and show its definition. Remove the page's ₹5,00,000 fallback from personal sizing. Missing or stale private data permits research only or an explicitly labelled simulation with user-supplied portfolio value, cash and exposures. A standalone ₹1 lakh portfolio can retain substantial cash.

**Limits.** Reuse deepAnalysisDecision.js and the final action after all plan suppressions. Respect the tighter rating cap and profile ceiling (Careful 8%, Balanced 12%, Growth 16% of portfolio). Subtract current holding value including dual listings. Cap each addition by remaining room, allowed tranche, liquidity and available budget. No buying above range, averaging into a blocked name or selling to finance another purchase.

**Joint risk.** Calculate sector exposure across all existing holdings and proposed buys. Use aligned adjusted daily returns over the trailing year, with at least 126 common sessions proposed. Flag pairs with correlation ≥0.75 and group connected pairs for a shared exposure check. Start testing configurable sector and correlated-group limits of 25% and 20% of portfolio respectively. These are proposed product parameters, not validated safety boundaries. Show missing classifications and insufficient overlap. Withhold a personal split if required exposure checks cannot be computed. Explain which check failed.

**Split method.** Use the verified ordering to select eligible buys. For Split, start with weights proportional to verified score divided by annualised volatility, requiring positive reliable volatility. This is a sizing heuristic, not an expected return model. Apply all caps together, freeze constrained positions or groups, and redistribute remaining funds among unconstrained names until no feasible addition remains. Round down to exchange lots in paise, reserve estimated purchase charges and recheck constraints after rounding. Allocate residual lots only within limits, prioritising the largest target shortfall then rank. Use a deterministic listing key for display stability. Keep the balance in cash. Choose one uses the same limits on one name only.

**Downside.** Show the rupee effect of a uniform 10% and 20% fall, a sector-specific shock and a repeat of each stock's observed drawdown. Label separate historical extremes as hypothetical when combined. Replay the worst common historical month using the same dates for all holdings where available. Compare current versus proposed portfolio losses and identify the largest contributor. If only the selected basket is covered, label that scope. Offer an optional maximum loss under the 20% shock on new purchases. Reduce deployment to loss budget divided by 0.20 and show cash retained. This cannot bound real losses.

### Worked acceptance example

Fictional prices, ₹1,00,000 usable cash, ₹10,00,000 portfolio base, Balanced. A has no room. B and C have ₹40,000 and ₹30,000 remaining permitted respectively. Assume both qualify, no shared limit binds, lot size one and a ₹100 illustrative charge reserve.

| Stock | Score | Price | Shares | Purchase | Loss at −20% |
|---|---:|---:|---:|---:|---:|
| A | 86 | ₹1,000 | 0 | ₹0 | ₹0 |
| B | 82 | ₹800 | 50 | ₹40,000 | ₹8,000 |
| C | 78 | ₹1,500 | 20 | ₹30,000 | ₹6,000 |

Buy ₹70,000, reserve ₹100 for charges and keep ₹29,900 unallocated. New purchases lose ₹14,000 in the scenario, excluding charges. If the user sets a ₹10,000 scenario loss budget, purchase value must stay at or below ₹50,000. If all fail, show ₹0 invested and ₹1,00,000 retained without charges.

## Delivery and release checks

1. **Shared data and parity.** Add a keyed useStockComparison composable with isolated instrument state, at most three concurrent loads, request cancellation and snapshot-scoped caching. Reuse existing analytics and peer endpoints. Measure fan-out before adding a batch API. Keep private snapshots account-scoped and clear on logout. Verify identical single-stock and comparison ratings, evidence dates, buy blocks and caps.
2. **Compare and choose.** Add a lazy Vue comparison panel, a pure ranking function and a reason-code renderer. Test HDFCBANK vs YESBANK, CAMS vs CDSL, THERMAX vs CUMMINSIND and HDFCBANK vs OLECTRA. Check missing peers, ties, provisional scores, BSE-only symbols, duplicate ISINs and partial failures. Do not assert a predetermined winner for live stocks.
3. **Allocate and stress test.** Add pure allocation and scenario modules. Test paise conservation, charges, zero cash, one unaffordable lot, stale quotes, split artefacts, over-cap holdings, correlated groups and missing histories. Assert input order independence, no blocked buys, and no breach of any limit. Show every binding limit in the UI.
4. **Validate before enabling personal recommendations.** Run Vitest and Playwright at 360, 390, 768 and 1440 px with masked amounts, keyboard navigation, fast changes and account switching. Benchmark against equal-weight eligible stocks and highest-score-only under identical cash and cost assumptions. Use publication-time data, delisted names and walk-forward windows. Report drawdown, downside, turnover, cash drag and coverage across market conditions. If point-in-time data is missing, report that limitation and keep unvalidated sizing experimental. Release behind a feature flag with scoring and policy versions.

Suggested release order — comparison and evidence first, then Choose one, then portfolio-aware sizing after risk validation. No change to existing single-stock scores in this project.
