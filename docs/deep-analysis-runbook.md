# Deep Analysis implementation runbook

**Status at handoff — planned, zero steps executed.** Read the [product audit](deep-analysis-decision-plan.md) for rationale. Use this file for execution and the [evidence ledger](deep-analysis-execution.tsv) for progress. The numbered steps are strictly sequential. The user requested a plan. Begin implementation only when asked to execute it.

## Instructions to give the implementing model

> Read the operating rules and run the progress checker. Work only on the first unfinished step. Read that step, its named files and its relevant tests. Write a failing test for each behavior before changing production logic. Fix only this step, run its full gate, inspect the diff and record evidence. Proceed to the next step only after the checker advances. On failure, diagnose and retry the current step. If blocked, report the exact failing case and resume point. Never skip a step or claim completion from a checklist alone. At the end perform step 25 and provide the verification report.

## Operating rules

1. From the repository root run `node docs/check-deep-analysis-progress.mjs`. Use the first pending step. Read the prior gate summary when resuming. Do not parallelize steps, batch unrelated changes, reset user edits, deploy, place orders, call paid AI or modify real broker data.
2. Record the current revision, dirty paths and the intended files. Paths below are basenames. Locate them using `rg --files`. Client roots are `client/src/{pages/tickertape,utils,components/deep-analysis,composables}`. Java roots are `gyanwire-server/src/{main,test}/java/com/gyanwire/analytics`. Look up existing helpers before creating files. If the repository has changed, document the equivalent path.
3. Take one case ID at a time in listed order. Put the ID in the test name or Java display name. Split compound cases into parameterized assertions. For an existing passing behavior, record a characterization test and demonstrate that a wrong fixture outcome would fail. Baseline and independent audit checks need no production change. Never weaken assertions, silently replace expected values, update snapshots blindly, skip tests or use retries to pass.
4. Run the narrow test, capture the failure and confirm it fails for the intended reason. Make the smallest change and rerun. Record command, fixture, expected and actual results, test path, revision and red/green evidence. If an old test enforces a defect, replace it with a stronger test and explain the audit requirement. Keep unrelated regressions intact.
5. Run every suite listed in the step after all cases pass, including earlier regression tests. A case marked PASS requires evidence for every subcase. An incomplete implementation, unused helper, failing suite, empty test discovery, skipped required check or mock-only production path cannot pass. For gated features test both disabled and enabled paths with controlled fixtures. Production stays in research mode until approved.
6. Store sanitized logs and notes under `docs/deep-analysis-evidence/NN/` during execution. Each ledger row has four tab-separated fields, ID, status, evidence path relative to the repository root and a concise actual result. Replace the hyphens. Use PENDING, ACTIVE, BLOCKED or PASS. Use a distinct case note per ID. Each note must include its ID, test and outcome. Each GATE note includes source revision or diff fingerprint, changed paths, actual commands, counts, failures, skips, artifact links and review outcome. Never include account data.
7. Update only the current step. Run the checker again. It checks order and documentation, it cannot verify that tests actually passed. Read the reports yourself. A gate can pass only after every case and all required suites pass. On a blocker, keep later rows PENDING. If an earlier requirement breaks, archive old evidence, reopen its earliest step and reset downstream rows to PENDING. Revalidate all affected gates in sequence.
8. For a genuinely external blocker, record attempted fixes, exact error, missing dependency and next command. Never fabricate filings, forecasts, company facts, simulated profitability or approval. Use retrospective fixture dates only in tests.

## Test commands

Run from the repository root. Check Node, npm, Java 17 compatibility, Gradle wrapper, dependencies and Playwright browser availability. Use the existing lockfile. Do not change infrastructure to force tests green. Vite uses strict port 5180 by default. Use an unused isolated port, for example 5198, in a separate terminal and ensure mocks intercept all API routes. Stop only the server you started.

```sh
git status --short
git rev-parse HEAD
node --version
npm --version
java -version
UI_PORT=5198 npm run dev:client
```

| Gate | Full regression command |
|---|---|
| C | `npm run test:client` |
| J | `(cd gyanwire-server && ./gradlew test --rerun-tasks)` |
| E | `PLAYWRIGHT_BASE_URL=http://localhost:5198 npm run test:e2e -- 'deep-analysis-.*[.]spec[.]js' --workers=1 --retries=0 --reporter=list` |
| B | `npm run build` |

Before E, use the same command with `--list` and verify every planned Deep Analysis browser file is selected. Name new files `e2e/deep-analysis-*.spec.js`. For step 24 and step 25 also run all affected shared-route specs. For final verification run the full isolated browser suite after confirming it uses safe fixtures. Any tests that need live accounts or external changes stay blocked pending a safe harness. Record the exact scope.

Narrow examples for development only.

```sh
npm run test:client -- client/src/utils/__tests__/deepAnalysisDecision.spec.js
(cd gyanwire-server && ./gradlew test --tests '*StockPlanRatingTest' --rerun-tasks)
PLAYWRIGHT_BASE_URL=http://localhost:5198 npm run test:e2e -- deep-analysis-stock-forecast.spec.js --workers=1 --retries=0
```

Reuse the existing forecast, analyst ranges, returns, score visibility, sell-above-average, tax checklist and recommendation tests. Java starting points include StockPlanRatingTest, MarketAnalyticsFundamentalsMergeTest, Phase1bPipelineAndMcpTest, Phase2BacktestGoldenSuiteTest, Phase3QuantResearchSuiteTest and TradebookLotsTest. Use rendered browser tests for behavior, not just source-string checks.

## Fixed test data and policies

These are synthetic test inputs. Proposed rules are versioned product choices. They require validation before real use.

- Freeze evaluation to 26 December 2026 at 12:00 IST. Use explicit publication dates and a fake exchange calendar. Fresh targets use 1 December 2026 with four independent analysts unless overridden. Use a real clock only in a separate clock-boundary test.
- **H** — HDFCBANK-like bank, 11.2% exposure, 12% cap, ₹861.20 quote, ₹859.80 prior adjusted close, 7/16 checks scored, missing capital and asset quality. Critical data missing must override attractive price signals.
- **S** — stale unowned idea priced ₹100, low ₹101, median ₹130, mean ₹125, high ₹150, dated 12 March 2026, RSI 29, no independent valuation. Also reproduce RELIANCE-like ₹1,228.80 and ₹1,621 median using the same date. Neither supports a current forecast.
- **CAMS** — ₹721, reference interval ₹730–799.09. The price is below the interval. No instruction should describe an upward move as a dip.
- **B** — equity ₹10,00,000 including eligible cash, holding ₹1,12,000, 12% limit, deployable ₹6,000, sector room ₹4,000, price ₹500, lot one, no other binding constraint. Keep amounts in paise and distinguish 12% from 0.12.
- **Book** — generate 42 fictional IDs with known quantities, distinct private values, two provider failures, one unsupported fund and one low-weight urgent review. Keep all rows for reconciliation. For target tests make a separate all-priced fixture with 28 eligible rows representing 77.63% by value.

### Decision oracle for step 12

Apply top to bottom. Use the first matching primary action and preserve independent warnings. Each condition must be explicit in test data. No model-generated text can override a blocked action.

| Condition | Owned | Unowned |
|---|---|---|
| Unresolved identity or invalid price | VERIFY | VERIFY |
| Verified severe thesis failure | REVIEW_EXIT | AVOID |
| Hard exposure limit exceeded | REVIEW_TRIM | BLOCK_ADD |
| Missing critical evidence | REVIEW_DATA | RESEARCH_INCOMPLETE |
| Valuation unavailable or expensive | HOLD_REVIEW | WATCH |
| Attractive but cash, exposure or event blocked | HOLD_BLOCKED | WATCH |
| Attractive and funded under validated policy | CONSIDER_ADD | CONSIDER_OPEN |
| Otherwise | HOLD | WATCH |

Unknown ownership allows research only. Action labels are proposals for review. No broker order endpoint belongs in this project change. A confirmed limit breach may still warrant review if the company grade is unavailable. It cannot create an unsupported sell quantity.

### Sizing oracle for steps 13–16

Use equity = marked assets + eligible cash − liabilities. Deduct reserves and pending commitments once. Remaining company room = max(0, cap × equity − held exposure − pending buys). Apply the same calculation to sector and overlap limits. Proposed buy budget is the smallest of cash, company, sector, group, risk, liquidity and user limits. Explicitly distinguish an optional, unused constraint from a missing required input. Round down to the largest lot multiple whose price plus fees fits. Round trim need up to whole tradable lots but never exceed verified sellable units. Record residual breach. No reliance on unsettled proceeds. Treat staging percentages as portions of one reserved budget.

## Sequential work orders

### Market data access

Read current verified data from the database first. Refresh from a provider for a selected stock when the required data is missing or stale. Keep passive portfolio comparisons and rankings on saved data. For the actively selected stock, Standing checks all saved peer records first and fills a shortfall of three comparable peer/valuation snapshots through the shared write-through fundamentals cache, with at most five targeted provider lookups; never fetch peer price histories. Batch background reads, keep missing coverage visible, and stop on a rate limit. Any new portfolio and search workflow should use a large fixture to verify network request counts as well as the rendered results.

### 01 · Baseline and isolated test harness

**Start only after reading the operating rules.**

**Locate** package.json, vite.config.js, playwright.config.js, e2e/fixtures/mockApi.js.

Record HEAD, dirty files, tool versions and existing suite counts. Start an isolated Vite instance. Build a shared deterministic fixture factory and intercept all API requests before navigation. Fail unexpected requests. Capture the current behavior of the three audit examples as diagnostic evidence.

- **01-A** Load signed-in and signed-out fixtures → correct states, zero real API traffic.
- **01-B** Freeze time and repeat the same fixture twice → identical IDs, amounts and dates.
- **01-C** Run C, J and E on the unchanged application → all relevant suites discovered and passing. Inventory any old expectations conflicting with the audit for replacement in their owning step.

**01-GATE** · Run C + J + E. Review each result above and attach evidence before advancing.

### 02 · Select one instrument atomically

**Start only after 01-GATE passes.**

**Locate** TickertapeDeepAnalysis.vue selectStock, onSearchSubmit, deepAnalysisSearch.js, useQuantAnalytics.js, useHoldingBrief.js.

Use a single selection object and monotonic request token. Clear previous name, prices, plan, peer data, tax rows and memo while switching. Reject responses for obsolete selections. Use the same selection path from every entry point.

- **02-A** Search RELIANCE then select HDFCBANK → no Reliance name or facts during or after transition.
- **02-B** Delay A, select B, resolve A last → B remains selected. Repeat A→B→A with different revisions.
- **02-C** Ambiguous names prompt a choice. Unmatched symbols and failed requests show retry without an old plan.
- **02-D** Same ticker on different venues with conflicting ISINs → no silent merge. Confirm aliases mapping to the same verified instrument.

**02-GATE** · Run C + E. Review each result above and attach evidence before advancing.

### 03 · Enforce privacy across surfaces

**Start only after 02-GATE passes.**

**Locate** TickertapeDeepAnalysis.vue, StockActionPlan.vue, all panels and formatting helpers.

Define a shared masked view for quantity, cost, invested amount, cash, absolute gain, lot detail and proposed trades. Keep public quotes separate. State whether percentages remain visible. Apply masking before formatting accessible content and exports.

- **03-A** Seed unique private quantities and costs → none visible in any tab, tooltip, accessible name, copy or export while masked.
- **03-B** Reveal then rehide and switch stocks → all personal amounts disappear again, public prices remain.
- **03-C** Change user or sign out during a delayed load → no old portfolio or memo appears.

**03-GATE** · Run C + E. Review each result above and attach evidence before advancing.

### 04 · Track origin and isolate demo data

**Start only after 03-GATE passes.**

**Locate** LakeCatalogRepository.java, HistoricalPriceBackfillService.java, MarketAnalyticsService.java, StockScreenerService.java, QuantAnalyticsController.java.

Add origin, dataset revision, effective time and provider to inputs and aggregates. Separate demo data from personal paths. Unknown origin fails closed. Preserve a labelled sandbox. Apply the rule to rankings, market breadth, backtests and AI evidence too.

- **04-A** Seed SMALLBASE and a realistic-looking demo symbol → both excluded from personal paths regardless of ticker.
- **04-B** Blend one verified and one demo row → recompute using only verified rows or mark the aggregate unavailable.
- **04-C** Missing metadata and unavailable provider → explicit unknown, no silent fallback to sample rows.
- **04-D** Wholly verified fixture → source and date survive API serialization, client normalization and rendering.

**04-GATE** · Run J + C + E. Review each result above and attach evidence before advancing.

### 05 · Normalize snapshot and freshness

**Start only after 04-GATE passes.**

**Locate** TradingCalendarService.java, FundamentalsMerge.java, deepAnalysisStockInput.js, useQuantAnalytics.js, usePortfolioForecast.js.

Represent quote, adjusted close, holdings, cash, filing and target timestamps independently. Bind snapshot to account, instrument, session, revision and policy. Use publication time for knowledge and trading calendar for quote freshness. Keep historical and executable prices separate.

- **05-A** Quote ₹861.20 and adjusted close ₹859.80 → labelled separately. All sizing uses the permitted quote.
- **05-B** Friday close on a weekend or holiday → last completed session. Missing next completed session → stale and sizing blocked.
- **05-C** Old filing fetched today and a future publication → neither becomes fresh through retrieval.
- **05-D** Two-for-one split → comparable history and quantities adjust once. Unresolved adjustment blocks sizing.

**05-GATE** · Run J + C + E. Review each result above and attach evidence before advancing.

### 06 · Unify analyst eligibility and zones

**Start only after 05-GATE passes.**

**Locate** deepAnalysisZones.js, deepAnalysisAnalyst.js, deepAnalysisStockForecast.js, AnalystTargetsCard.vue, StockForecastCard.vue.

Create one pure evaluator for effective target date, analyst count, validity, median or mean fallback, source and exclusions. Use the same reference for all panels. Keep stale opinions in history only. Remove the RSI-driven downside forecast. Use the existing mean/1.10 rule only as a labelled scenario.

- **06-A** Ages 89 and 90 days pass, 91 days fails. Two analysts fail, three pass. Missing or future dates fail.
- **06-B** Apply fixture S → stale, no current comparison or bands, no −0.0% even at RSI 29.
- **06-C** Median alone with valid metadata → comparison available, bands unavailable. No median with verified mean → explicitly labelled mean.
- **06-D** Negative, zero, malformed or inverted targets → no eligible range. Low above mean/1.10 → no add interval.
- **06-E** Mean ₹110 and low ₹90 → ₹90–100 interval. Test one tick below, each boundary and one tick above. Assign each price exactly one state.

**06-GATE** · Run C + E. Review each result above and attach evidence before advancing.

### 07 · Reconcile the portfolio target comparison

**Start only after 06-GATE passes.**

**Locate** deepAnalysisForecast.js, usePortfolioForecast.js, portfolio header in TickertapeDeepAnalysis.vue.

Use step 06 for every row. Report weighted return on eligible holdings alone, covered count and weight, excluded reasons and contribution by name. Separate an optional flat-remainder scenario. Do not silently omit unpriced positions from the denominator.

- **07-A** Two ₹1,000 positions, one fresh +30% target → +30% on 50% covered. Only explicit flat scenario gives +15%.
- **07-B** Replace fresh target with S → zero eligible, no headline return. Missing prices → total coverage unknown until reconciled.
- **07-C** ₹3,000 at +10% and ₹1,000 at −10% → +5% weighted. Changing quantity or target updates the correct contribution once.
- **07-D** Partial timeout then retry → missing names visible, no duplicate totals or stale response overwrite.

**07-GATE** · Run C + E. Review each result above and attach evidence before advancing.

### 08 · Require business evidence before grading

**Start only after 07-GATE passes.**

**Locate** deepAnalysisBusinessType.js, deepAnalysisScoreWeights.js, deepAnalysisPlan.js scoreHealthAndOverall, StockPlanRating.java.

Freeze expected fields by business type before examining availability. Separate missing from inapplicable and require essential fields. Share policy fixtures between Java and client. Prevent decisionScore from driving a public verdict when overallScore is suppressed.

- **08-A** Fixture H with 7/16 applicable → insufficient evidence, no Good or safe target size. Explain the seventeenth excluded check.
- **08-B** 59/100 applicable scored → suppress. 60/100 with required fields present → eligible. Remove a required field → suppress regardless of total.
- **08-C** Only price checks available → price trend allowed, no company grade. Zero applicable checks → no division by zero or empty 0/0 card.
- **08-D** Same evidence across profiles → identical company grade and normalized contributions. Java and client agree on shared fixtures.

**08-GATE** · Run J + C + E. Review each result above and attach evidence before advancing.

### 09 · Build type-specific financial checks

**Start only after 08-GATE passes.**

**Locate** FundamentalsMerge.java, deepAnalysisBusinessType.js, deepAnalysisMetricScore.js, StockPlanBuyChecks.java.

Use the existing business-type registry. For each type record required fields, units, source, period, freshness, comparisons and missing policy. Use audit §4B. Extend the registry only where needed. Complete one type and its tests at a time.

- **09-A** Bank and NBFC fixtures → highlight asset quality and capital adequacy. Missing critical capital data blocks grade. Industrial debt thresholds do not apply.
- **09-B** Insurer and market services → relevant solvency, business value or fee metrics. Unsupported inputs remain missing.
- **09-C** Order-driven, general, software and asset-heavy fixtures → show appropriate margin, conversion and leverage evidence. Merger jumps flagged.
- **09-D** Fund, unknown and diversified issuer → no fabricated operating-company score. Only supported methods shown.
- **09-E** Provider summary without a filing URL → named provider, no “from filings” label. Compare year-on-year periods of equal length only.

**09-GATE** · Run J + C. Review each result above and attach evidence before advancing.

### 10 · Build evidence-backed investment cases

**Start only after 09-GATE passes.**

**Locate** deepAnalysisReturns.js, deepAnalysisStanding.js, WindowReturn.java, StockActionPlan.vue.

Build up to three strengths and three counterpoints using metric, period, comparison, significance, source and next check. Deduplicate correlated signals. Label price history separately. Add dated events, drawdown recovery, liquidity and matched benchmarks.

- **10-A** Revenue rises 20% while cash conversion falls → both facts and opposing interpretations visible.
- **10-B** Two peers → no rank. Three comparable peers → rank with sample and period. Mismatched metrics excluded.
- **10-C** Ten-year CAGR with no five-year series → no claim of realized five-year wealth. Unrecovered drawdown never says recovered.
- **10-D** No verified positive catalyst → honest absence. Repeated RSI and trend evidence cannot generate multiple independent strengths.

**10-GATE** · Run C + J + E. Review each result above and attach evidence before advancing.

### 11 · Build independent valuation scenarios

**Start only after 10-GATE passes.**

**Locate** deepAnalysisMetricScore.js, market/StockPlanRating.java, StockActionPlan.vue.

Separate intrinsic assumptions from analyst comparisons. Use supported sector methods in audit §4B. Define price, distributions, horizon, uncertainty and required inputs. Show sensitivity and implied assumptions. No unvalidated model may authorize buying.

- **11-A** EPS ₹10 and multiples 8/10/12 at ₹100 → scenario prices ₹80/100/120, price returns −20/0/+20%. Add ₹2 distribution once for total returns.
- **11-B** Loss-making issuer with unsupported multiple → unavailable, no invented fair value. Bank uses suitable book-value method when supported.
- **11-C** Stale targets with reliable independent evidence → research remains visible, stale reference contributes nothing.
- **11-D** Changing one assumption updates only dependent values. Missing methodology or unsigned-off policy → research only, no allocation.

**11-GATE** · Run C + J + E. Review each result above and attach evidence before advancing.

### 12 · Centralize the action resolver

**Start only after 11-GATE passes.**

**Locate** deepAnalysisDecision.js, deepAnalysisPlan.js, StockPlanRating.java, GyanwireRecommendationsService.java.

Implement the ordered table below as a pure versioned function. Return one action, reason codes, blocking reasons, next trigger and independent warnings. Keep the server authoritative for portfolio calculations. Client rendering consumes that response. Use shared golden fixtures to detect drift.

- **12-A** Run every row of the action table for owned and unowned cases → expected code and reason.
- **12-B** Unknown ownership → research only. Invalid identity → verify, never size. A known risk warning remains visible during quote failure.
- **12-C** Material thesis failure plus overweight plus positive momentum → exit review wins, other warnings retained.
- **12-D** Changing average cost, selected chart window or risk style cannot reverse a verified thesis failure. Identical snapshots produce identical decisions.

**12-GATE** · Run C + J. Review each result above and attach evidence before advancing.

### 13 · Calculate funded position sizes

**Start only after 12-GATE passes.**

**Locate** deepAnalysisDecision.js, deepAnalysisStockInput.js, deepAnalysisPlan.js, PortfolioRiskSizer.java, TickertapeDeepAnalysis.vue effectiveBudgetInr.

Remove assumed personal capital, ₹50,000 floor and proxy cash. Use integer paise, explicit percentage units, sellable lots and the sizing rules below. Keep sandbox capital isolated. Return binding constraint and remaining exposure.

- **13-A** Fixture B → eight shares before costs, seven if ₹1 cost consumes the same envelope. Lot size three with no fees → six shares.
- **13-B** Zero or unavailable cash → no funded adds. ₹20,000 real portfolio → 12% ceiling ₹2,400. No ₹5 lakh fallback.
- **13-C** ₹1.35 lakh held against ₹1.2 lakh cap at ₹500 → 30 shares excess. Only 20 sellable → 20 maximum and ₹5,000 unresolved.
- **13-D** Pledged, unsettled, unknown sellable quantity and zero price → no unsupported sale amount. Exact cap → no trim.
- **13-E** Loss room ₹1,000 and fractional stress 0.25 → ₹4,000 risk room. Required stress absent → withhold size.

**13-GATE** · Run C + J. Review each result above and attach evidence before advancing.

### 14 · Render one stock plan and conditional ladder

**Start only after 13-GATE passes.**

**Locate** StockActionPlan.vue, DeepAnalysisGuide.vue, StockForecastCard.vue, deepAnalysisPlan.js.

Replace parallel action text with the resolver output. Show ownership, action, main reason, strongest evidence, countercase, trigger, cancellation rule and review time first. Collapse detail. Render optional 30/35/35 tranches only for eligible funded buys. Recheck before each tranche.

- **14-A** H → incomplete evidence, no Good or starter. S → no tracker, add instruction or dangling trigger. CAMS ₹721 vs ₹730 lower edge → recovery language, never pullback.
- **14-B** Ten lots → 3/3/4 under floor-first-two rule. One lot → one valid step. Never exceed budget or create zero-lot steps.
- **14-C** Cross a cap, change quote or expire evidence after tranche one → recompute and cancel invalid remaining steps.
- **14-D** Exit review below cost stays visible. Remove absolute “never sell” promises. Unowned symbols never show personal sale timing.

**14-GATE** · Run C + E. Review each result above and attach evidence before advancing.

### 15 · Assess all holdings in one portfolio snapshot

**Start only after 14-GATE passes.**

**Locate** QuantAnalyticsController.java, MarketAnalyticsService.java, deepAnalysisHoldings.js, useQuantAnalytics.js.

Add a read-only batch assessment with account-scoped authorization, bounded concurrency, deduplicated source reads, snapshot revision and per-instrument failure status. Use resolver and sizing from steps 12–13. Preserve unknown weights and mismatch reasons.

- **15-A** 42 unique holdings with two timeouts and one unsupported fund → 39 assessed, two errors and one unsupported. All 42 visible exactly once.
- **15-B** Same ISIN across two listings → consolidate verified exposure once, retain lot provenance. Same ticker with distinct IDs stays separate.
- **15-C** Concurrent refresh then delayed response → latest complete revision wins. Never combine different cash snapshots.
- **15-D** Account A followed by B → no cross-account response, cache or log disclosure. Retry failures only and reconcile totals.

**15-GATE** · Run J + C + E. Review each result above and attach evidence before advancing.

### 16 · Allocate shared cash and measure portfolio risk

**Start only after 15-GATE passes.**

**Locate** PortfolioRiskSizer.java, new portfolio allocation service, deepAnalysisHoldings.js.

Reserve commitments and protected cash once. Aggregate issuer, sector and known fund exposure. Sort eligible rows by evidence quality, conservative margin, lower incremental risk then stable ID. Deduct each allocation and recalculate limits before next. Return a preview only.

- **16-A** ₹6,000 usable and two ₹4,000 candidates → first ₹4,000, second at most ₹2,000 before costs. Reverse input order → identical outcome.
- **16-B** No cash and proposed trim → no reuse of unsettled proceeds. External contribution counted once. Reserve exceeding cash → zero buys.
- **16-C** Two holdings in same sector with ₹3,000 room → combined additions ≤₹3,000. Unknown fund overlap is disclosed.
- **16-D** 60% at −10% and 40% at −20% → −14% stress. Missing second shock → −6 percentage points known contribution and 40% unmodelled.
- **16-E** Test no-new-cash, contribute and raise-cash goals. With seeded random books verify nonnegative balances, cap limits on buys and whole lots.

**16-GATE** · Run J + C. Review each result above and attach evidence before advancing.

### 17 · Make Portfolio the decision dashboard

**Start only after 16-GATE passes.**

**Locate** TickertapeDeepAnalysis.vue Portfolio branch, SectorPerformanceTable.vue, usePortfolioForecast.js.

Default to actions for connected users and search otherwise. Show changes, severity, weights, reason, next review, budget and before/after risk. Keep top five as shortcuts. Group unchanged rows. Add filters, goal controls and a preview. Keep the stock search accessible.

- **17-A** 42-row fixture → action counts plus unresolved rows total 42. A small urgent holding ranks before a large unchanged holding.
- **17-B** Filters and sorting retain correct totals, no change to underlying allocations. Queue, top five and search open identical plans.
- **17-C** Empty, loading, disconnected, partially priced and failed states → explicit recovery, no invented ownership.
- **17-D** Change preview budget → show affected names and before/after cash without sending any order. Back navigation restores filters.

**17-GATE** · Run C + E. Review each result above and attach evidence before advancing.

### 18 · Reconcile tax lots and privacy controls

**Start only after 17-GATE passes.**

**Locate** TradebookLots.java, TaxLotDiagnosticService.java, deepAnalysisTax.js, TickertapeDeepAnalysis.vue.

Show grouped missing-lot remediation. Match FIFO lots, transfers, splits and partial sales. Version assumptions by instrument and effective date. Avoid new tax rules without verified sources. Separate account controls from signals. Test changes to consent and deletion only with mocked endpoints.

- **18-A** Buy 10 then 5, sell 12 → three units remain in lot two. Two-for-one split → six units, unchanged total basis.
- **18-B** Test day before, on and after the configured anniversary. Unsupported instrument, unknown transfer or mismatched balance → unavailable tax estimate.
- **18-C** No lots → one reconciliation task, no duplicate unknown messages. No personal tax card for unowned stock.
- **18-D** Mock pause, resume, cancelled delete and failed delete → accurate state and no premature success. Hidden values stay hidden.

**18-GATE** · Run J + C + E. Review each result above and attach evidence before advancing.

### 19 · Repair discovery and comparison

**Start only after 18-GATE passes.**

**Locate** StockScreenerService.java, GyanwireRecommendationsService.java, TickertapeDeepAnalysis.vue, SectorPerformanceTable.vue.

Move sector exploration to discovery. Disclose verified universe, filters, exclusions, rank order, coverage and dates. Make presets explicit. Preserve search state. Compare up to three candidates on the same basis. Label recommendations as candidates.

- **19-A** Test each preset including founder threshold, debt exclusions for banks, low-base growth and merger filter → matching evidence visible.
- **19-B** Two eligible sector members → no average. Three → correct statistic and count with window. Demo members excluded.
- **19-C** At existing >70 cutoff, 70 excluded and 71 eligible. Apply deterministic order before top ten. No grade or disqualified source → no candidate.
- **19-D** Open candidate and return → filters preserved. Three-company comparison keeps same dates, units and horizon. A missing input remains unknown.

**19-GATE** · Run J + C + E. Review each result above and attach evidence before advancing.

### 20 · Validate market context and explanations

**Start only after 19-GATE passes.**

**Locate** RegimeDetectorService.java, QuantRagService.java, DeepAnalysisMemoService.java, Ask AI panel.

Display named universe, timestamp, breadth counts, volatility index and benchmark sources. Version and label thresholds. Generate explanations only from snapshot evidence IDs. Validate numbers, ownership, action and dates. Fall back to a deterministic explanation on mismatch. Use mocked model responses.

- **20-A** 9 up and 7 down from 16 of 500 → disclose partial sample and suppress broad-market verdict. Missing VIX stays unknown.
- **20-B** Complete breadth fixture including unchanged names → denominator and percentage reconcile. Mood alone cannot change primary action.
- **20-C** Model invents a target, claims a buy despite a block or cites a stale snapshot → reject and use safe fallback.
- **20-D** Why wait, what improved and what would change this decision → cited facts, countercase and next event. Masked mode never sends private amounts to the model.

**20-GATE** · Run J + C + E. Review each result above and attach evidence before advancing.

### 21 · Record changes and review reminders

**Start only after 20-GATE passes.**

**Locate** SignalLedgerService.java, DailyQuantReportService.java, existing signal history UI and account preferences.

Keep market signal history separate from private decision history. Store minimal versioned snapshots under consent. Compare last successful review with current data. Support acknowledge, dismiss, snooze and opt-in in-app reminders. Use fake clock and local delivery stub.

- **21-A** Same snapshot twice → no duplicate event. Threshold crossing → one event with old and new facts.
- **21-B** Failed refresh → no fabricated change. Verified severe event remains visible despite price-alert snooze.
- **21-C** Snooze expiry and material revision → correct reevaluation. No consent or paused use → no new private history or reminders.
- **21-D** Policy revision vs market change → distinct labels. Old memo expires. Cross-account history inaccessible.

**21-GATE** · Run J + C + E. Review each result above and attach evidence before advancing.

### 22 · Eliminate future information in replay

**Start only after 21-GATE passes.**

**Locate** BacktestEngineService.java, FundamentalsSnapshotPitBuilder.java, FeatureStoreBuilder.java, WalkForwardValidator.java.

Replace the current fundamentals map in historical loops with as-of joins using publication timestamps and historical membership. Preserve revisions and delistings. Distinguish adjusted return features from raw fills. Reuse the decision policy for a dedicated replay separate from existing strategies.

- **22-A** Report ending March, published May → unavailable in April. A June revision cannot affect May decisions.
- **22-B** Mutate all future observations and rerun → byte-equivalent earlier signals and fills. No current-company list substituted for historical membership.
- **22-C** Delisted constituent remains through exit, later listing absent beforehand. Split and dividend applied exactly once.
- **22-D** Missing point-in-time data → labelled price-only experiment or unavailable. No claim that this validates the full decision policy.

**22-GATE** · Run J. Review each result above and attach evidence before advancing.

### 23 · Verify trading simulation and report outcomes

**Start only after 22-GATE passes.**

**Locate** BacktestEngineService.java, IndianCostModel.java, IndianTaxModel.java, TearSheetCalculator.java, Test a Strategy tab.

Test both existing strategies and policy replay separately. Expose date range, warm-up, next-session fills, cost and tax assumptions, cash yield and failure stress. Compare matched total-return benchmark and unchanged holdings. Report drawdown, recovery, turnover and actual terminal wealth.

- **23-A** Signal at close ₹100, next open ₹105 → fill at ₹105 plus configured costs. No next session → no fill.
- **23-B** ₹1,000 starting cash, buy five at ₹100, sell five at ₹110 and ₹10 total costs with tax and yield disabled → ₹1,040 ending cash.
- **23-C** Equity 100→80→90 → −20% drawdown, unrecovered. Repeat 0/30/60/100% failure losses on a fixed ₹100 position → losses ₹0/30/60/100 once.
- **23-D** Same inputs and seed → identical output. Separate train and future test dates. Report underperformance and unavailable benchmarks explicitly.

**23-GATE** · Run J + C + E. Review each result above and attach evidence before advancing.

### 24 · Run end-to-end acceptance and accessibility

**Start only after 23-GATE passes.**

**Locate** e2e/deep-analysis-*.spec.js, both shared routes, new cross-surface tests.

Run the full user journeys below at 390×844 and 1440×900. Use keyboard navigation and axe. Compare UI to expected API fixtures independently. Check network requests for forbidden effects. Save sanitized evidence.

- **24-A** Signed in → portfolio → risk row → stock plan → search → compare → return. Matching snapshot, reason, action and amounts throughout.
- **24-B** Signed out, missing broker, provider outage, retry and session expiry → no leaked stale data. Both Kite and MCP routes work.
- **24-C** All six functions reachable with keyboard, focus restored after dialogs, no page overflow or inaccessible primary action. No new serious or critical axe findings.
- **24-D** Repeat timeouts, rapid selection and H/S/CAMS cases twice without retries → stable outcome, no console errors or order requests.

**24-GATE** · Run C + J + E + B. Review each result above and attach evidence before advancing.

### 25 · Audit execution and decide readiness

**Start only after 24-GATE passes.**

**Locate** Complete diff, evidence ledger, original audit, test reports and release record.

Stop feature work. Perform the independent verification procedure at the end of this file. Reopen the earliest affected step on any mismatch. Produce the final report with separate engineering and investment-validation outcomes.

- **25-A** Remove one saved case result from a copy of the ledger → audit detects missing coverage. Restore it and check for duplicate or skipped IDs.
- **25-B** Recompute H, S, B, CAMS and shared-cash outcomes without importing implementation helpers → matches UI and API. Verify sample exclusion and masked tax lots.
- **25-C** Run clean full suites and build on the same source revision → no unexplained failure, skipped required test or unreviewed change.
- **25-D** Insufficient historical evidence, underperformance or incomplete observation → predictive recommendations remain disabled even if software tests pass. Record the rollout decision.

**25-GATE** · Run C + J + E + B. Review each result above and attach evidence before advancing.

## Final verification procedure for step 25

1. Freeze the implementation revision. Record HEAD and a fingerprint of tracked and untracked implementation files excluding evidence. Preserve local changes. Re-run the suite commands on this same source with clean test state, disabled retries and fresh reports. If any source changes, repeat the affected checks.
2. Reconcile the IDs in this plan, ledger, named tests and result files. Each case must have relevant assertions and observed results. Inspect failed attempts, unexpected omissions, test filtering and new skips. Treat step 25's own checks as audit evidence. Before closing 25, verify steps 01–24, then record 25 and run the checker again.
3. Review the actual diff and trace a real code path for each group below. Check that the production page uses the tested path, including failures and feature flags. A new helper with no caller fails review. Review API → normalized snapshot → decision → displayed action → history. Compare independent arithmetic to the signed-off fixtures.
4. Exercise the journeys from step 24 in a new browser context. Check desktop and mobile screenshots, keyboard focus, masked data, network mocks and console errors. Rerun the stale-symbol switch with responses deliberately reversed. Record the count of conflicting actions, stale actionable targets, identity mismatches, leaked values, budget overruns and future-data leaks. Each must be zero.
5. Review evaluation results by market period against the two benchmarks after costs. Require a predefined evaluation period, samples, acceptance thresholds and observation-mode record before any rollout. If these are missing, report insufficient evidence and keep predictive actions disabled. A passing implementation does not establish investment performance.
6. Write `docs/deep-analysis-verification.md` using the template below. If a required engineering check fails, mark the final gate BLOCKED and reopen the earliest responsible step. Correct it, repeat downstream gates and issue a fresh report. Do not deploy or enable real recommendations from this runbook.

### Requirement coverage matrix

| Original audit area | Steps to verify |
|---|---|
| Identity, quote timing, privacy and provenance | 02–05, 18, 24 |
| Analyst consistency and incomplete coverage | 06–08, 14 |
| Positive evidence, risk, valuation and business types | 08–12, 20 |
| Single decision, exit, trim, limits and tranches | 12–16 |
| Entire portfolio, shared budget and goal preview | 15–17 |
| Tax, consent, discovery, market, AI and history | 18–21 |
| Historical validity, observations and release | 22–25 |

### Required final report

- Revision, date, environment, source fingerprint and deviations from plan.
- Completed steps out of 25, passed cases out of 102, missing evidence IDs and reopened steps.
- Table of commands, actual pass/fail/skip counts, duration and report paths.
- Coverage matrix with production file, test ID, observed result and evidence link per requirement.
- Independent fixture calculations and six defect counts from the final verification.
- Unresolved issues, affected users, recorded limitations and exact next action.
- **Engineering verdict** — PASS only when every required case and gate passes. Otherwise BLOCKED.
- **Investment validation** — supported, unsupported or insufficient evidence, with period, data origin and benchmark results. Keep rollout disabled unless separately authorized.

## Progress checker limitations

The checker validates ledger structure, ordering and presence of evidence notes. It cannot prove that a test ran, a financial claim is valid or a production integration works. Step 25 is mandatory even if the ledger looks complete.

### Standing: peer-driven rotation review

Show ordinal place and common-panel operating quality separately; never use a zero percentile as a business-quality score. Consider an illustrative maximum 20% rotation only with three peers sharing at least three operating metrics, a quality gap of at least 10 points, a peer score of at least 70, and a no-higher same-date P/B (banks and NBFCs) or P/E (other companies) snapshot. These are conservative screening assumptions, not backtested return predictions. Require usable price and sellable quantities for the scenario, keep the stock action plan independent, estimate a 0.5% charges allowance and tax reserve from available FIFO lots, and leave net proceeds and cost-recovery hurdle unknown when lots are missing. Respect privacy masking. Missing valuation cannot justify a switch.

### Stock-agnostic growth coverage

The requested N-year return remains unavailable unless the requested window is covered. The Growth card separately calculates annualized adjusted-price growth over the actual dates available (minimum one calendar year and at least 200 observations per calendar year), and clearly labels shorter history. For a newer listing, show the actual cumulative adjusted return without annualizing or scoring it. The selected-stock fundamentals refresh first reads verified publication-dated DuckDB fundamentals and the shared PostgreSQL provider cache; only a missing/stale snapshot can refresh the web provider, whose successful response is written back through the existing cache. Merge all company fields while preserving current published filing evidence. A dated provider observation without a confirmed filing publication date is not scored in the verified rating. A separate live-only provisional rating may use independently measured fields from recognised providers observed within seven days, with no future retrieval/publication or stale known reporting period. Maintain the same 60% coverage threshold and show separate verified coverage. Do not manufacture publication dates, treat provider scores as verified filings, or use them for filing-based trade sizing or peer rank. The passive saved-stock path is not allowed to fetch provider data.

Use explicit percent-point bands for operating/EBIT/EBITDA margin and ROE/ROCE; these are research heuristics, not backtested forecasts. An actual-history risk-adjusted return may be calculated from the same available-window annualized return and volatility when the requested window is longer than the listing history. If even the provisional coverage is insufficient, display the available-evidence score separately from the unavailable overall rating and name the unscored checks.
