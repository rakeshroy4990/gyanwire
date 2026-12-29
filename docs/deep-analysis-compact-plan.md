# Gyanwire Deep Analysis · Compact stock review and wider coverage

Implementation handoff • 28 December 2026 • /share-market/kite/deep-analysis

**Goal** — Within the first screen, answer “How does this company look?”, “What matters most?” and “What can I do next?” A user researching an unfamiliar company deserves the same evidence as a holder. Only portfolio-specific actions depend on holdings.

## 1. Audit and priority

I inspected the signed-in localhost page on 28 December 2026, measured HDFCBANK at three viewport sizes and selected four more listings through search. These are rendered app observations. They do not independently validate financial figures or establish market-wide coverage. The signed-out page also repeated the introductory copy. No application changes are part of this plan.

### Signed-in baseline

All heights and offsets are CSS pixels. Verdict top is measured from document start, including the Kite header. Region height excludes the surrounding app. Counts use rendered innerText split on whitespace, including labels, numbers and controls. Compare like for like in task 01.

| Viewport | Document height | Deep Analysis height | Verdict top | Core ratings height |
|---|---:|---:|---:|---:|
| Desktop 1440×900 | 8,639 | 8,104 | 1,524 | 4,463 |
| Shared window 709×828 | 10,765 | 10,065 | 2,172 | 5,408 |
| Mobile 390×844 | 15,728 | 14,880 | 3,265 | 7,618 |

**First layout fix.** The HDFCBANK region contained about 1,894 words, including 973 in core ratings. The stock chooser alone was 1,479 px tall on mobile, including 791 px of exchange history. Even moving ratings below an accordion leaves the verdict offscreen. On mobile, the region itself began at 604 px. Compact the route header, move portfolio forecast to Portfolio, and put search, identity and the decision ahead of history, the full holding list and filters. Retain access to privacy and account controls.

### Live cases to reproduce using frozen, anonymized fixtures

| Search selection | What the page showed | Required result |
|---|---|---|
| WALCHANNAG · NSE | Market research 34/100, “Full rating coverage” 5/5, business type unverified. Financial growth covered 25% with revenue +80.63% YoY. | Say “5 market checks complete · Company assessment incomplete”. Show revenue and the missing inputs without a business score. |
| ADVANIHOTR · BSE | Core research 47/100. Five checks scored, six needed out of ten. Growth 4.0/10 with 75% coverage including provider data. | Show provisional growth separately. Explain which eligible company checks could close the gap. |
| OLECTRA · NSE | Market research 65/100 and 5/5 with business classification unresolved. Growth 6.3/10 with 67% coverage. The −2.5% projection was trend-only. Targets arrived without a publication date. | Keep the basis beside the percentage. Say “Targets undated” in details. Separate this from the three searches where no usable targets arrived. |
| BOMDYEING · NSE | “Growth 79/100 Strong” above “Insufficient data” with 45% financial coverage. Core checks 7/13, eight required. Finance 1/6. Zero growth peer candidates checked. | Show “Business growth · Partial” with dated facts. Put the composite contribution in methodology. Collapse missing rows and omit an empty peer table. |

All four searches resolved, displayed research and paused action advice. No history-only fallback was required to reproduce these problems. Prioritize the scope of the rating, classification and missing financial evidence alongside archive repair. The small sample cannot estimate the frequency of any failure.

| Priority | Evidence in the project | Consequence |
|---|---|---|
| P0 | TickertapeDeepAnalysis.vue, historyOnly and the plan branch. Non-total-return coverage, archive gaps or inactive status can set stockPlan to null. The fallback focuses on peers. A separate found=false branch shows a price-history notice. | A valid issuer can look empty. Keep restrictions on price actions while displaying independent research. |
| P0 | ExchangeHistory.java sets found=false when there are no bars. restoreListingAnalysis can subsequently recover history or attach issuer facts. deepAnalysisGrowth.js returns null for !stock.found. | Inspect the final response. Separate listing identity, trades and eligible facts. |
| P0 | useQuantAnalytics.js catches peer errors as an empty array. loadStock10Y retains prior data during a request. Page-level growth and plan comparisons rely mainly on symbol, while forecastQuote has stronger checks. | Failed peers can look like no peers. Test same-symbol venue switches and late responses. |
| P1 | StockActionPlan.vue opens hero, rating, zones, staggered, steps and guardrails together. Forecast and targets precede core ratings. ExchangeHistory sits above all seven tabs. | Evidence and repeated instructions compete with the conclusion. |
| P1 | FinancialGrowthCard appears inside ratings and on Growth. The legacy growth group includes annualized share returns. Financial growth uses its own /10 model. | Two different questions share a name. Keep both calculations and label them separately. |
| P1 | groupHealthChecksIntoSections already provides scores, labels and coverage. StockForecastCard already uses stockForecastHeadline. | Reuse the existing judgments. Add the missing reason and next step instead of building a new scoring engine. |

**Local checks.** The 23 Dec 2026 NSE and BSE BhavCopy files contain 3,765 and 5,011 rows across instrument types. CAMS, OLECTRA, HDFCBANK, WALCHANNAG, ARE&M and ADVANIHOTR occur in both with matching ISINs. This verifies one session only. The local fundamentals_current/v15 Parquet snapshot contains 16 symbols, only HDFCBANK among those six. The bundled issuer-filings.json contains five banks. Neither file represents the complete service. Other caches, published datasets and live providers contribute separately.

**Reproduced scoring gap.** For a synthetic general company with dated revenue and profit YoY, buildFinancialGrowth returned two metrics, 45% weight and no score. The threshold requires two metrics and at least 50%. With found=false it returned null even with those facts. Display the two figures and explain what is missing. Never lower the threshold to fill a card. The targeted baseline passed 60 tests in 14 files, including source-string assertions that cannot establish visual quality.

## 2. Target experience

Keep the route, login, holdings shortcuts and three-character search. Signed out, show “Deep Analysis” and “Sign in to research a stock or review your holdings” with one local sign-in button. Signed in, show a compact search, holdings picker, selected company, exchange, quote with timestamp and controls. Show one line of masked holding context when applicable. Move the guide behind Help and full history into Price & risk. Keep the existing public disclosures.

**Illustrative default view** — synthetic numbers, independent of any real stock. Each row opens the relevant evidence. Only one detail panel opens at a time.

| Area | Takeaway | Why | Next step |
|---|---|---|---|
| Overall | Mixed · 61/100 | Profits grew, valuation is stretched | Review valuation |
| Business growth | Healthy · 7/10 | Three-year EPS rose 15% annually | Compare sales |
| Financial health | Weak | Debt rose faster than earnings | Check interest cover |
| Valuation | Expensive versus peers | P/E 34× versus median 22× | Inspect peers |
| Price & risk | Limited history | Two sessions missing | View coverage |
| Peer standing | Unranked | Only two comparable companies | View comparisons |
| 1-year outlook | +8% · analyst consensus | Based on dated targets | View target range |
| Dividend | Reported · 1.2% yield | Payment history incomplete | Check payouts |

Use examples only when supported by the active model and evidence. Never infer that a high multiple is expensive from a single comparison alone. Never ship the sample values. For sparse data use “Business growth · Partial · Sales +12%, profit +6% YoY · Check annual results”. For an unresolved listing use one “Choose exchange and series” prompt. Avoid a stack of empty cards.

**Presentation contract**

- One summary with the existing eligible verdict, highest-priority blocker or risk, and one primary action. A research-only rating must say “Research only”. When blocked, replace trade actions with a specific inspection or recovery step. Never suppress critical warnings behind a click.
- Use one row per area. Target 24 words per row including its action, 40 words for the hero and 180 visible words in the default stock panel. Exclude global navigation, legal text, identity, controls and mandatory warnings from the word count. Prefer authored short templates to clipping.
- At 1440×900 show the decision and first three rows without scrolling. At 390×844 show the decision and first row. Target row heights ≤80/112 CSS px respectively at normal zoom. Permit wrapping and zoom. Never hide text to pass a measurement.
- Keep Stock plan and Growth directly accessible. Group Portfolio, Screener, Assistant, Backtest and Taxes under Tools on narrow screens. Preserve tab IDs, selected listing, keyboard navigation and focus. Keep search accessible across tabs. Hide stock-specific details on unrelated tools.
- Use text with color, visible focus, real buttons, aria-expanded and aria-controls. Restore focus on close. Tables scroll inside their container. No horizontal page scroll at 320 px.

## 3. Rules that every task must preserve

Use the following precedence per section. Keep eligibility independent from loading and errors.

1. Identity conflict or ambiguous selection → show the listing picker, clear earlier results and block cross-listing output.
2. Unsupported instrument → mark the affected metric inapplicable. Keep available instrument history. Suspended or delisted → show status prominently and suppress trading prompts.
3. Eligible, current evidence → existing band, one decisive figure with period, one action. Show provisional status inline. A refresh failure with usable saved evidence preserves its source and date.
4. Some facts but no valid score → Partial, best available figures, missing requirement. Stale facts may appear dated in details only. Never turn null into zero or “Weak”.
5. No usable evidence → Loading, Failed, Missing or Stale as appropriate. Retry only transient failures. Group unavailable optional areas under a single “Data gaps” disclosure with a reason and next step per area.

For existing /100 sections use deepAnalysisScoreLabel.js (68+ Strong, 45–67 Mixed, below 45 Weak). For financial growth reuse the existing /10 bands (8, 6, 4). Keep coverage weights separate from check counts. No averaging across scales. For reasons, use an existing blocking check first, otherwise the lowest eligible scored check for Mixed/Weak or highest for Strong, stable original order for ties. Use only comparable checks within the area. If no suitable reason exists, show coverage or the missing input. Never infer a trend from one observation.

## 4. Implementation queue

Run tasks in order. Each task is a separate reviewable change. Paths below are relative to client/src or gyanwire-server/src/main/java/com/gyanwire unless prefixed with e2e or docs. Read the current diff first. Preserve unrelated work. Do not rewrite the page, replace providers, change weights or touch order execution.

### 01 · Freeze the baseline

- Extend e2e/fixtures/deepAnalysisBaseline.js and add e2e/deep-analysis-compact.spec.js using deepAnalysisTest.js. Isolate requests and fix the clock. Cover signed out, holder, non-holder, partial archive with facts, no trades with facts, no quote, failed peers, inactive listing and ambiguous identity.
- Record screenshots, full-region and summary-only visible words, section heights, scroll height, first visible decision, request counts and timings at both target sizes. Remove personal data from saved evidence. Record current failures separately.
- **Pass** when every fixture is deterministic, unexpected requests fail and the baseline is saved under docs/deep-analysis-evidence/compact/. Reproduce the signed-in cases above using isolated fixtures. Request counts, cold/warm latency and the 100-issuer audit remain outstanding.

### 02 · Make listing changes safe

- In pages/tickertape/TickertapeDeepAnalysis.vue and composables/useQuantAnalytics.js reuse the existing request sequence and identity checks. Use listingId plus venue, series, symbol and ISIN where supplied. Include account and lookback in request scope. Preserve legacy unqualified lookups.
- On selection invalidate old stock, peers, quote, dividend and brief display immediately. Reject late successes and failures. Separate peer loading/error/empty. Do not block the selected stock on optional sector aggregation. Preserve privacy masking and logout resets.
- **Pass** when a delayed NSE response cannot overwrite a BSE selection with the same ticker, including after a failed second request. A peer timeout shows retry and leaves the selected stock intact.

### 03 · Separate research availability from trade eligibility

- Add utils/deepAnalysisAvailability.js and tests. Accept the final selected response, identity match and per-source state. Return independent identity, history, quote, financials, growth, peers, forecast and dividend states. Reuse existing plan blockers. Do not derive trade permission from research.
- In utils/deepAnalysisGrowth.js separate the price-found guard from validated issuer research eligibility. Require resolved identity and matching evidence for the no-bars path. Preserve all publication, freshness, sector and coverage tests. Never force found=true on a price response.
- In the page replace the exclusive historyOnly/found fallback with a common research summary. Keep existing plan calculation gated. Extract reusable company checks from deepAnalysisPlan.js without feeding synthetic prices to buildDeepAnalysisPlan. Use rankStanding independently. Decouple dividendListing from plan availability only for previously supported verified identities.
- **Pass** when a resolved issuer with zero bars still shows eligible financial facts, raw history never enables trading, and unresolved identities show no issuer facts. Full-data decisions and quantities stay identical.

### 04 · Build one summary adapter

- Add utils/deepAnalysisSummary.js. Export buildAnalysisSummary returning hero and rows. Each row has id, state, label, reason, actionId, actionLabel, evidenceIds, asOf and provisional. Keep numbers in the source model. Map action IDs to existing panels, tabs or retry handlers. No HTML or network calls.
- Reuse plan.ratingSections, displayed rating logic, financialGrowth, forecast headline and existing blockers. Show the legacy mixed growth score only in rating methodology, labelled “Growth contribution including share returns”. Move the historical return check to Price & risk for display only.
- **Pass** with tests at all band boundaries, valid zero, stale, null, negative, insufficient coverage, provisional and blocked cases. Every action must resolve to an actual control.

### 05 · Replace the long default stack

- Add components/deep-analysis/AnalysisSummary.vue and a reusable expandable row. Wire them into the page and StockActionPlan.vue. Keep one hero. Replace multiple open flags with a single expandedId initially null. Reset on listing changes. Preserve user inputs during expansion.
- Keep essential controls, privacy, active warnings and risk style visible. Show the detected business type with a short explanation of which metrics apply. Rename “Judge this stock using” to “Price history period”. It controls lookback, separate from risk style. After changing 10Y to 3Y, show the actual window and affected price metrics or explicitly say the verdict is unchanged. Keep financial statement periods independent. Preserve search keyboard selection and the existing list size.
- **Pass** when the first-screen and keyboard criteria in section 2 pass and user-visible figures match the old fixture.

### 06 · Give each detail one home

| Existing surface | Default takeaway and action | Expanded content |
|---|---|---|
| Growth | Business score or available YoY figures → Open Growth | FinancialGrowthCard only on Growth. Show two leading metrics first, then full table and sources. Return to the selected stock. |
| Finance | Existing band and main sector-specific risk → Inspect checks | Health checks, dates, missing inputs. Use lender metrics for banks. |
| Value | Existing assessment or unscored multiple → Check basis | Comparable period, valuation inputs, exclusions. No current multiple from a stale quote. |
| Price & risk | Risk band or history limitation → View history | ExchangeHistory, adjusted returns, drawdown, benchmark, gaps and basis. |
| Standing | Eligible rank and peer count → Compare | One StandingPeerComparison. Below three comparable peers show available comparisons without rank. |
| Outlook | One signed percentage with basis → See assumptions | StockForecastCard and AnalystTargetsCard together. Distinguish dated consensus, indicative comparison and low-confidence trend. Suppress unsupported percentages. |
| Dividend | Verified payment or yield → View payouts | StockDividendCard with dates and source. Missing evidence differs from verified zero. |
| Next move | First eligible step or exact blocker → Review plan | Consolidate zones, staggered amounts and next steps. Keep sell-below-average preference, triggered checklist and tax warnings accessible. No duplicate instructions. |

**Pass** when each detail has one entry point from the summary, all prior information remains reachable and a trend projection never appears as consensus. Update layout-dependent tests to open panels before asserting content.

### 07 · Make the data gap measurable

- Trace SymbolResolveService → QuantAnalyticsController stock10Y → analytics/history/ExchangeHistory.analyze → analytics/market/MarketAnalyticsService.restoreListingAnalysis → attachSelectedFundamentals → frontend eligibility. Inspect the final response and exchangeSnapshot separately. A restored verified series must not be downgraded by the archive snapshot.
- Add optional research metadata to the existing authenticated /api/analytics/stocks/{symbol}/10y response. Preserve found and existing fields. Include listingResolved, issuerResolved and per-domain status, reasonCode, source, asOf, availableFields and missingFields. Keep peer and brief errors on their own requests. Do not expose credentials, raw provider errors or holdings.
- Use stable reasons such as AMBIGUOUS_LISTING, NO_TRADES, ARCHIVE_GAP, UNVERIFIED_ACTIONS, NO_ISSUER_MATCH, NO_FILING, MISSING_PERIOD, STALE, PROVIDER_TIMEOUT and RATE_LIMITED. Map these in task 03 with backwards-compatible defaults. Do not call missing analyst coverage a provider error.
- **Pass** with Java contract tests for full, restored, raw, no-trades, ambiguous and legacy results. Verify old clients still work. Record the first failing stage per field before changing ingestion.

### 08 · Recover existing evidence before fetching more

- First trace classification in deepAnalysisBusinessType.js and deepAnalysisGrowth.js. Compare master sector, industry, verified issuer facts, selected model and check IDs for the two 5/5 examples. A generic growth model can coexist with an unknown trading model. Preserve the stricter rule. Test that a market-only result never says “Full rating coverage”.
- For the zero-peer case, count the candidate pool before filtering, after sector and business-type matching, and after shared dated evidence checks. Distinguish no candidates, fetch failure and insufficient comparability. With zero candidates hide the “Top 3” caption, switch percentage and self-only table. Show one reason and a meaningful recovery action.

- Check ExchangeHistory.issuerSymbol. A unique verified ISIN association may share company facts. Never share exchange quotes, bars, trading status or holdings by name. For BSE-only issuers use an exact supported BSE identity or report unavailable. Test mismatched ISIN, multiple matches, aliases and renamed tickers.
- Inspect FundamentalsMerge, NseFiledFundamentalsService, YahooChartService.annualGrowth and isUsableSavedFundamentals. Compare raw, merged and accepted metric keys. A usable general snapshot can still lack annual periods. Verify that before adding targeted refresh. Preserve filed data and existing source precedence.
- For each growth_<metric>_<years>y_pct require metricEvidence with source, period, comparisonPeriod, annual_statement basis and valid publication or permitted retrieval time. Preserve comparable units, fiscal scope and revision date. Show supported shorter windows for new listings. Reuse existing exclusions for invalid CAGR and financial sectors.
- **Pass** with fixtures where a saved partial snapshot gains eligible EPS evidence, provider failure preserves dated facts, a missing date remains unscored and a BSE-only security never inherits an unrelated NSE issuer.

### 09 · Fill verified gaps at scale

- Produce a read-only inventory by listing, venue, expected trading session, statement period and missing field. Compare market_directory, market_action, archive coverage, catalogued Parquet and provider caches. Distinguish pre-listing periods, no trade, unconfirmed sessions and missing files. Never use arbitrary version filenames as the active catalog.
- Use existing ExchangeSync and HistoryIngestionMain paths for missing published sessions. Verify corporate actions separately. Keep raw, split-adjusted and total-return series distinct. No synthetic candles. Run a small staging batch and verify idempotency before scheduling a wider import.
- For absent financials, reuse existing supported sources first. If BSE-only coverage remains absent, isolate a separate BSE filing adapter behind the same evidence contract after validating source access and field mapping. No ticker-specific patches. If unavailable, keep explicit missing reasons and report the affected count.
- Deduplicate refreshes by issuer or listing as appropriate, dataset and period. Respect cooldowns, bound concurrency and retry only transient errors. Refresh market history after completed sessions, financials on new filings or expiry. No bulk downloads on a search keystroke. Reuse active caches and preserve last valid data. Never retry indefinitely for an uncovered analyst target.
- **Pass** when repeating the batch creates no duplicate rows, warm searches avoid redundant provider calls, and optional failures leave usable sections visible. Keep imports separate from UI deployment.

### 10 · Finish the remaining tabs

- Portfolio → show sector exposure or comparison result and “View contributors”. Preserve minimum sample rules. Screener → show matching count and active filters, with “Review matches” or “Relax filters”.
- Assistant → one dated market mood and “See drivers”. Collapse memo and rankings. Label market-wide context separately from the stock. Backtest → show after-cost result and benchmark when comparable, then “Review assumptions”. Keep synthetic labels visible.
- Taxes → show the triggered check or unknown holding period with “Review lots”. Privacy → show masking state and “Manage data”. Keep deletion separate with existing confirmation. Never turn an administrative section into a stock rating.
- **Pass** when all seven tabs remain reachable, tools retain state, and changing stocks does not display an earlier memo or results as current.

### 11 · Verify and release

**Fixed cases** — HDFCBANK for a bank, CAMS for business classification, OLECTRA for forecast basis, WALCHANNAG for company-name search, ARE&M for punctuation, ADVANIHOTR for a less familiar listing. Test both exchanges where available. Select another BSE-only company, recent IPO, inactive listing and ETF from the actual directory. Never hardcode their expected prices or scores.

**Random coverage audit** — Use a stable seeded sample of 100 distinct active equity issuers from the directory, separate from fixed cases. Select 25 each from NSE-only, BSE-only, dual-listed NSE and dual-listed BSE, excluding previously selected ISINs. If a group is smaller, report its actual size. Keep IPOs and unsupported instruments identified. Run the same snapshot and sample before and after. Use a controlled read-only environment and provider limits. Record cold and warm timings separately.

| Measure | Release check |
|---|---|
| Identity | Every selected listing resolves correctly or explicitly blocks. Zero cross-listing leaks. |
| Useful coverage | Count issuers with at least two eligible business metrics and one dated price observation. Report numerator and denominator per group, plus business-only and price-only counts. |
| Depth | Report actual counts for valid quote, adjusted history, financials, scored growth, eligible peers and dated analyst coverage separately. Never count a placeholder as data. |
| Improvement | No previously eligible facts lost on frozen inputs. Recover every known valid hidden fixture. For live gaps report counts recovered by stage and remaining provider limitations. Do not claim broad coverage without measured improvement. |
| Readability | Meet section 2 budgets and reduce default region words and height by at least 50% against the same full fixture. Measure the decision and first rows from document top at all three sizes. If mobile fails, adjust shared header spacing only for this route and regression-test other Kite tabs. Capture before/after screenshots. |
| Safety | Zero new trade prompts on blocked fixtures. No unmasked amounts in visible text or accessible labels. Existing eligible decisions unchanged. |
| Speed | Record p50/p95 selection-to-first-useful-summary and request counts. No warm p95 regression against baseline under identical conditions. Expanding cached details triggers no repeat full analysis. |

Run from the repository root. Use an isolated local Vite instance on port 5198 for mocked browser tests.

```sh
npm run test:client
(cd gyanwire-server && ./gradlew test)
npm run build
git diff --check
# In another terminal start the UI with UI_PORT=5198 npm run dev:client
PLAYWRIGHT_BASE_URL=http://localhost:5198 npm run test:e2e -- 'deep-analysis-.*[.]spec[.]js' --workers=1 --retries=0
```

Deploy additive metadata first. Enable the compact view behind a temporary UI flag. Compare against the existing view on identical responses. Roll back the flag on identity, masking, eligibility or rendering regressions. Pause any faulty backfill separately and retain the last verified catalog. Remove the old layout and flag only after the checks pass.

## 5. Copyable instruction for the implementing model

> Read docs/deep-analysis-compact-plan.md. Execute only task NN, using the numbered prerequisites and shared rules. Inspect the working changes and the named files before editing. Add the failing fixture first, make the smallest change, run relevant tests and inspect the rendered behavior for UI tasks. Preserve unrelated edits, score thresholds, evidence rules, privacy and action blockers. Never invent data, change a ticker-specific result or weaken a test to pass. Save a short evidence note under docs/deep-analysis-evidence/compact/NN.md with changed files, commands, results, remaining gaps and the next task. Mark the task passed only when its acceptance checks are evidenced. If external data is unavailable, distinguish mocked verification from live coverage. Do not deploy or run a production backfill as part of a coding task.
