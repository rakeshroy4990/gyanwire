# Playwright regression recovery plan — 30 December 2026

## Baseline

Source: `playwright-results.log` (completed run at 10:07 IST), `test-results/.last-run.json`, the 47 failure snapshots in `test-results/`, and current frontend/test source. 134 executed in 3.6 minutes with 5 workers; 87 passed (64.9%), 47 failed (35.1%). The last-run JSON independently contains 47 failed test IDs. No reported skipped/flaky tests. This is a real browser run, unlike prior restricted-shell launch failures. Failure numbers below refer to numbered errors in the log, not execution order. This plan does not change production code or tests.

## Rules for execution

- Save the baseline log and failure inventory before subsequent Playwright runs overwrite them. Keep the existing 5180 development app isolated from the 5181 Playwright UI; verify `PLAYWRIGHT_BASE_URL`, server URL and strict port agree. Run from the host Terminal if the agent shell cannot bind localhost or launch Chromium. Do not treat startup errors as test failures or passes.
- Treat each failure as a hypothesis until its first failing assertion and all later assertions pass. Update selectors/fixtures only for deliberately changed product contracts; fix the product when the intended behavior is broken. Do not increase timeouts, add sleeps, skip tests, remove meaningful assertions or substitute fake financial values. Keep fixtures deterministic, isolated, and use exchange/listing-specific data. Tests must not accidentally make real broker or paid provider calls.
- For every stage: reproduce targeted failures, implement the smallest coherent change, run relevant existing and added unit/component tests, run all affected Playwright specs (including previously passing cases), then manually verify the actual UI on Kite and Tickertape as applicable. Save evidence and update status per stage. Do not proceed until that stage is green in a real browser. Where a stage intersects another root cause, run the stage-specific cases and keep the full spec gate open until dependent stages land; do not claim full completion.
- Preserve verified price/identity, dated source, privacy, risk, coverage, and no-advice-on-unavailable-data policies. A fixture correction must have negative controls for invalid or incomplete data. No production fallback to a made-up default stock solely to satisfy a test.
- Keep the existing 87 passes green. Final gate: full client unit suite, full Playwright run at 5 workers and repeat previously failing cases (serial or repeat-each 2). No skips or retries masking failures; 134/134 original tests or equivalent verified replacement coverage, plus new regression cases. Record pass/fail totals, screenshots and any relevant console/network errors. Manual signed-in stock audit is a separate gate from mocked E2E.

## Execution stages

### 1. Stabilize stock selection and API fixtures (P0, 9 failures)

IDs 2, 8, 9, 11, 12, 13, 15, 25, 27. In the analyst snapshot RELIANCE is selected but an alert says returned market data did not match its listing: resolver now returns NSE/listingId 1 but history fixture lacks matching identity. In returns-risk and rupee-assumptions snapshots the combobox is empty, Analyze Stock is disabled, and no plan exists; old fixtures assume automatic default stock selection with no connected holdings. `initializeWhenSignedIn()` now selects a holding if present, otherwise leaves selection empty. Correct explicit selection setup (do not force a default in app). Create reusable fixture builders for instrument identity, symbol resolution, verified history coverage, current quote and dated fundamentals; inspect `analysisAvailability` and selection validation. Explicitly model no holdings, selected holding, no results, NSE/BSE and stale response. Ensure router classic/compact mode intentional in every test. Verify full and insufficient-history returns, Sharpe/Nifty comparison, year change, risk cap, verdict drawer, page width, and analyst ranges; these are downstream assertions susceptible to further failures once setup works. Verify no plan if mismatched listing or no selection, no fallback to unrelated stock.

Files: `e2e/deep-analysis-analyst-targets.spec.js`, `deep-analysis-returns-risk.spec.js`, `deep-analysis-rupee-assumptions.spec.js`, `e2e/fixtures/deepAnalysisBaseline.js`, `deepAnalysisTest.js`, `TickertapeDeepAnalysis.vue`, `deepAnalysisAvailability.js`, `deepAnalysisStockInput.js`.

### 2. Search, top holdings, privacy and identity flows (P0, 19 failures)

IDs 5, 6, 7, 10, 17, 20, 21, 22, 24, 29, 31, 34, 38, 39, 40, 41, 43, 44, 46. Snapshots show current combobox name `Search Indian stocks by ticker, company name, ISIN or BSE code`, Analyze/Analyze Stock action, and top-five list buttons named by symbol plus weight, while tests search old `Or search any Indian stock ...`, `Build Stock Plan`, `Top holdings`, and `#1/#2` buttons. Use shared semantic helpers scoped to Choose a stock to analyze and its named portfolio list; select exact listing with keyboard/click, explicit exchange, and wait for matching stock plan. Update top-holdings interaction to verify current visible pills, correct invested-value ordering on Kite and market-value on MCP, selected badge, search replacement and suggestion dismissal. The old compact test assumes a collapsible picker; preserve its useful stale search and dropdown dismissal coverage without pretending the old control exists. Keep one test for no-holdings isolation and one for correct full portfolio rank. Test rapid query/holding switch, stale resolution, ambiguous exchange, retry, tax privacy and account reset with no previous-account leakage; do not simply replace labels and stop. Bank/insurer fixtures must retain NII/ROE/PB, model-specific skipped ratios, standing and peer-outage assertions and verify actual computations. Right-sized holding shows Keep holding; zero cash blocks buying; opening a different instrument resets the override. Add checks for exact exchange/ISIN plus stale requests, keyboard Escape, and click outside. If old assertions relied on portfolio rank order, select intended symbol explicitly and separately assert correct ranking.

Files: `deep-analysis-action-today-copy`, `baseline`, `buy-strategy-rating`, `compact`, `rupee-assumptions`, `sell-above-average`, `stock-forecast`, `tax-checklist-portfolio` specs, shared fixtures, holding/search composables and page. Follow original security and calculation contracts, revalidate all downstream assertions.

### 3. Price, analyst forecast, dividend and request economy (P0, 7 failures)

IDs 4, 14, 18, 19, 42, 45, 47. Forecast snapshots show “today’s share price is missing” rather than the expected numeric forecast or unpublished-target copy. `currentWebQuote` checks status ok, matching venue, INR, valid timestamps, and current session; old fixtures mostly provide only `last_raw_close`. Add compliant quote fixture fields, retain fixtures for missing/stale/wrong venue and future/stale analyst reports. Portfolio forecast moved to Portfolio tab (page source), and fixture INFY now ranks ahead of HDFCBANK by invested amount: verify aggregate there, select HDFCBANK explicitly and verify profit-booking sell line, scope quotes/quantities and date. Confirm intended discoverability of portfolio summary (test new tab location or restore header only if product requirement remains). Broker snapshot, history close and verified current price must be distinctly labeled; no historical fallback for current trade advice. Dividend request now needs NSE `.NS`/BSE numeric `.BO`, exactTrailing=true and matching providerSymbol plus `TRAILING_365_DAY_EVENTS`; old mock expects bare symbol and returns only DPS/yield. Correct fixture and assert exact gross annual income, yield at verified price, masked values, owned/unowned, zero vs unknown, wrong provider/basis rejection. 42-holding request failure currently received zero quote requests (old expected bare HDFCBANK). Determine whether missing exchange metadata prevented request; wait for relevant requests explicitly, assert 1 cached portfolio batch, one selected listing dividend request when eligible, no per-holding fan-out, no unverified or duplicate requests when missing metadata, and no cross-account reuse. Keep actual product defects separate from missing mock data and from intentional policy changes.

Files: `deep-analysis-forecast-sell-line.spec.js`, `deep-analysis-stock-forecast.spec.js`, `deepAnalysisStockInput.js`, `deepAnalysisPortfolioImpact.js`, `usePortfolioForecast.js`, `useHoldingBrief.js`, `StockForecastCard.vue`, `StockDividendCard.vue`, `stockQuote.service.js`, `TickertapeDeepAnalysis.vue`. Verify HDFCBANK, INFY, RELIANCE and BSE-only fixtures, dates and no fabricated price/projection.

### 4. Recommendations and screening (P1, 4 failures)

IDs 16, 23, 26, 28. Two tests cannot find filters because startup has no selected stock; adopt stage 1 helper, then confirm changing risk style feeds the next recommendation request and Open Plan resets years to 10 from 5. Two tests expect removed copy “matching companies based on reported business numbers”; current page uses `N matches · Review matches` / `Relax filters`. Scope to screener results and assert count, actual rows, intended API payload and clearing prior rows on failed recommendations; verify loading, empty, and error states. Confirm no stale recommendation or screener data after mode switch. Do not merely assert changed copy.

Files: `deep-analysis-gyanwire-recommendations.spec.js`, `TickertapeDeepAnalysis.vue`, analytics service/composable.

### 5. Responsive layout and accessible comparison privacy (P1, 4 failures)

IDs 1, 3, 35, 37. Compact 709x828 reports 828.265625 bottom after scroll; use a narrowly justified subpixel tolerance (at most 1 CSS px) for geometric checks. The prior scroll-before-assert change weakened original first-screen requirement in `docs/deep-analysis-compact-plan.md` (decision + first three rows at 1440x900; decision + first row at 390x844). Restore unscrolled assertions and fix excessive vertical layout caused by new attention/risk panels; assess 709 shared window separately, keep evidence and critical warnings visible/reachable and retain keyboard/focus tests. Test 320, 390, 430, 709, 1280, 1440 in light/dark; no document overflow, all controls readable. Mobile nav is a confirmed layout defect: MCP Server right edge 395.15625 on both 390 and 360 phone widths. Fix nav CSS/wrapping and verify every menu link is within viewport/usable without clipping. Comparison P3 strict-mode violation resolves two Show values elements (one comparison-related control and header); target the intended visible privacy control scoped to its region and assert toggle state, cash input, mask/unmask and no extra history calls. Check for genuinely duplicated accessible controls and distinguish labels if needed; do not use arbitrary `.first()`.

Files: `AnalysisSummary.vue`, `PositionRiskCard.vue`, `TickertapeDeepAnalysis.vue`, shared navigation/styles, `StockComparison.vue`, `deep-analysis-compact.spec.js`, `deep-analysis-comparison.spec.js`, `mobile-share-market-nav.spec.js`.

### 6. News-to-ideas, plan board and public journey (P1, 4 failures)

IDs 30, 32, 33, 36. Idea studio snapshot uses “Best fit” badge while explanatory sentence still says “Start here”; align product copy and assert badge within the correct idea card, compare/launch behavior. Plan board has two legitimate buttons for Edit with captions (flow node and timeline row); scope by region and verify both surfaces open same step. Desktop/mobile journey expects research field at `/`, which now renders news-to-business landing; `/research` redirects to `/news`. Verify current intended landing CTA, news workspace and actual research interaction, redirect, pricing and all legal/contact routes (later assertions have not yet executed). If legacy journey no longer exists, replace with equivalent explicit navigation coverage rather than silently dropping it. Check mobile and desktop manually.

Files: `e2e/flow.spec.js`, `e2e/journey.spec.js`, `IdeaStudioPage.vue`, `IdeaStudioCard.vue`, plan board, router, landing and research pages.

### 7. Full regression and sign-off

- Run all original 134 tests and added tests. Re-run failed subsets until green, then full suite at five workers. Use `set -o pipefail` so tee does not hide test exit status. Example from host: `npx playwright test --reporter=line 2>&1 | tee playwright-results.log`; retain reports separately per stage. For structured failure output consider Playwright JSON or HTML reporter in addition to line output and use `--last-failed` only after preserving baseline. Use `npm run test:client` for full frontend suite.
- Manually check signed-in Kite and Tickertape at desktop/mobile with HDFCBANK, CAMS, THERMAX, INFY, RELIANCE, YESBANK, HAL, LIC, OLECTRA and at least one BSE-only listing; verify exact identity, source timestamps, risk colours, dividend, comparison, accessibility, privacy and request count. For stocks without data validate clear unavailable states, not invented values. Avoid trading or real account changes.
- Cross-check the existing colour and comparison execution plans: status (9/9), attention (6/6), position risk (5/5), detailed status (5/5) passed this baseline, comparison 17/18. This is evidence for those test cases, not proof that all real-data scenarios or prior acceptance gates completed.
- Record final baseline-to-after count, stage evidence, actual code/test fixes versus fixture updates, unresolved issues and manual coverage. Completion requires zero unresolved original failures and zero new failures; if infrastructure blocks execution, record blocked rather than pass.

## Results by spec

| Spec | Passed | Failed | Total |
|---|---:|---:|---:|
| `e2e/deep-analysis-action-today-copy.spec.js` | 0 | 1 | 1 |
| `e2e/deep-analysis-analyst-targets.spec.js` | 0 | 1 | 1 |
| `e2e/deep-analysis-attention.spec.js` | 6 | 0 | 6 |
| `e2e/deep-analysis-baseline.spec.js` | 3 | 1 | 4 |
| `e2e/deep-analysis-buy-strategy-rating.spec.js` | 2 | 7 | 9 |
| `e2e/deep-analysis-compact.spec.js` | 10 | 2 | 12 |
| `e2e/deep-analysis-comparison.spec.js` | 17 | 1 | 18 |
| `e2e/deep-analysis-details.spec.js` | 5 | 0 | 5 |
| `e2e/deep-analysis-forecast-sell-line.spec.js` | 0 | 1 | 1 |
| `e2e/deep-analysis-guide.spec.js` | 1 | 0 | 1 |
| `e2e/deep-analysis-gyanwire-recommendations.spec.js` | 4 | 4 | 8 |
| `e2e/deep-analysis-position-risk.spec.js` | 5 | 0 | 5 |
| `e2e/deep-analysis-returns-risk.spec.js` | 0 | 2 | 2 |
| `e2e/deep-analysis-rupee-assumptions.spec.js` | 0 | 7 | 7 |
| `e2e/deep-analysis-sell-above-average.spec.js` | 2 | 1 | 3 |
| `e2e/deep-analysis-status.spec.js` | 9 | 0 | 9 |
| `e2e/deep-analysis-stock-forecast.spec.js` | 3 | 11 | 14 |
| `e2e/deep-analysis-tax-checklist-portfolio.spec.js` | 3 | 2 | 5 |
| `e2e/flow.spec.js` | 3 | 2 | 5 |
| `e2e/journey.spec.js` | 0 | 2 | 2 |
| `e2e/kite-first-load.spec.js` | 2 | 0 | 2 |
| `e2e/mobile-share-market-nav.spec.js` | 6 | 2 | 8 |
| `e2e/profile-set-password.spec.js` | 4 | 0 | 4 |
| `e2e/tmp/overflow.spec.js` | 2 | 0 | 2 |
| **Total** | **87** | **47** | **134** |

## Complete failure ledger

All 47 failures are assigned exactly once. Each is pending implementation/revalidation.

| Log ID | Stage | Spec and case | First observed failure |
|---:|---:|---|---|
| 1 | 5 | e2e/deep-analysis-compact.spec.js:14:3 › compact stock view 709 | expect(await row.evaluate(el=&gt;el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(height); |
| 2 | 1 | e2e/deep-analysis-analyst-targets.spec.js:59:1 › Kite Deep Analysis shows analyst buy, hold, and sell ranges with a price rank | getByRole('region', { name: 'Analyst targets for RELIANCE' }).getByRole('heading', { name: 'Analyst targets for RELIANCE' }) |
| 3 | 5 | e2e/deep-analysis-comparison.spec.js:75:1 › P3 allocation, simulation, privacy and no extra stock requests | if(await page.getByText('Show values',{exact:true}).isVisible())await page.getByText('Show values',{exact:true}).click(); |
| 4 | 3 | e2e/deep-analysis-forecast-sell-line.spec.js:88:1 › HDFCBANK profit-booking uses the analyst sell line and the header shows the portfolio forecast | getByRole('complementary', { name: 'Portfolio 1Y forecast' }).getByText('Portfolio 1Y forecast') |
| 5 | 2 | e2e/deep-analysis-action-today-copy.spec.js:80:1 › a right-sized holding shows Keep holding instead of a ₹0 trade amount | await page.getByRole('button', { name: /#2 INFY/ }).click(); |
| 6 | 2 | e2e/deep-analysis-baseline.spec.js:15:1 › 01-A signed-in entry uses only fixture holdings | await page.getByText('Top holdings',{exact:true}).click(); |
| 7 | 2 | e2e/deep-analysis-buy-strategy-rating.spec.js:169:1 › LIC Stock Plan treats zero debt as no reported debt and skips insurer cash ratios | await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill(symbol); |
| 8 | 1 | e2e/deep-analysis-returns-risk.spec.js:69:1 › Stock Plan shows the N-year return, Nifty 50 comparison, and Sharpe label | getByText('Long-Term Growth Power', { exact: true }) |
| 9 | 1 | e2e/deep-analysis-rupee-assumptions.spec.js:98:1 › old rupee and verdict sections are gone and filters sit above the plan | getByRole('group', { name: 'Stock Plan filters' }) |
| 10 | 2 | e2e/deep-analysis-compact.spec.js:56:1 › holding picker replaces stale search text and closes after selection | await page.getByText('Top holdings',{exact:true}).click(); |
| 11 | 1 | e2e/deep-analysis-returns-risk.spec.js:78:1 › Stock Plan hides a 10-year return when the stock has only 8 months of prices | getByText('Long-Term Growth Power', { exact: true }) |
| 12 | 1 | e2e/deep-analysis-rupee-assumptions.spec.js:121:1 › the Stock Plan shows core area ratings and the verdict drawer still opens | getByRole('group', { name: 'Stock Plan filters' }) |
| 13 | 1 | e2e/deep-analysis-rupee-assumptions.spec.js:144:1 › changing the year window reloads history | getByRole('group', { name: 'Stock Plan filters' }) |
| 14 | 3 | e2e/deep-analysis-stock-forecast.spec.js:119:1 › 06-B Deep Analysis shows an analyst comparison under selling pressure without a downside forecast | getByRole('region', { name: '1-year forecast for HDFCBANK' }).getByText(/^[+−-]\d+\.\d%$/) |
| 15 | 1 | e2e/deep-analysis-rupee-assumptions.spec.js:153:1 › changing taste updates the comfort cap and can change the verdict score | getByRole('group', { name: 'Stock Plan filters' }) |
| 16 | 4 | e2e/deep-analysis-gyanwire-recommendations.spec.js:107:1 › changing taste on the Stock Plan makes the next recommendations load use that taste | await page.getByRole('group', { name: 'Stock Plan filters' }).getByRole('button', { name: 'Careful & Steady' }).click(); |
| 17 | 2 | e2e/deep-analysis-buy-strategy-rating.spec.js:176:1 › bank Stock Plan skips cash-cycle ratios and names the unpublished liability figures | await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill(symbol); |
| 18 | 3 | e2e/deep-analysis-stock-forecast.spec.js:156:1 › Deep Analysis shows loading and unavailable forecast copy without inventing a percent | getByRole('region', { name: '1-year forecast for HDFCBANK' }).getByText('A 1-year forecast is unavailable for HDFCBANK because analyst targets were not published.') |
| 19 | 3 | e2e/deep-analysis-stock-forecast.spec.js:180:1 › Tickertape Deep Analysis shows the same per-stock 1-year forecast | getByRole('region', { name: '1-year forecast for HDFCBANK' }).getByText(/^[+−-]\d+\.\d%$/) |
| 20 | 2 | e2e/deep-analysis-sell-above-average.spec.js:101:1 › opening another stock turns the sell-below-average toggle off | await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill('INFY'); |
| 21 | 2 | e2e/deep-analysis-stock-forecast.spec.js:208:1 › 02-A switching from a searched company to a holding clears the searched identity | getByRole('button', { name: /#1 HDFCBANK/ }) |
| 22 | 2 | e2e/deep-analysis-rupee-assumptions.spec.js:171:1 › Kite cash of zero keeps the buy plan from suggesting a purchase | await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill('RELIANCE'); |
| 23 | 4 | e2e/deep-analysis-gyanwire-recommendations.spec.js:120:1 › Open Plan from recommendations uses the 10-year Stock Plan window | await page.getByRole('group', { name: 'Stock Plan filters' }).getByRole('button', { name: '5 years' }).click(); |
| 24 | 2 | e2e/deep-analysis-buy-strategy-rating.spec.js:184:1 › HDFCBANK shows price evidence and explains why the company rating is unavailable | await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill(symbol); |
| 25 | 1 | e2e/deep-analysis-rupee-assumptions.spec.js:201:1 › Tickertape Deep Analysis shows the same filters and verdict details | getByRole('group', { name: 'Stock Plan filters' }) |
| 26 | 4 | e2e/deep-analysis-gyanwire-recommendations.spec.js:165:1 › an existing Find Strong Stocks preset still runs the fundamental screener | getByText('matching companies based on reported business numbers') |
| 27 | 1 | e2e/deep-analysis-rupee-assumptions.spec.js:207:1 › Deep Analysis keeps the page width token on desktop and mobile | getByRole('group', { name: 'Stock Plan filters' }) |
| 28 | 4 | e2e/deep-analysis-gyanwire-recommendations.spec.js:194:1 › a failed Gyanwire Recommendations load does not keep the fundamental screener table | getByText('matching companies based on reported business numbers') |
| 29 | 2 | e2e/deep-analysis-stock-forecast.spec.js:229:1 › 02-C ambiguous suggestions stay unresolved and an unavailable stock can be retried | await page.getByRole('button', { name: 'Build Stock Plan' }).click(); |
| 30 | 6 | e2e/flow.spec.js:19:3 › idea studio › story, ideas, compare and launch chooser | getByText('Start here', { exact: true }) |
| 31 | 2 | e2e/deep-analysis-tax-checklist-portfolio.spec.js:118:1 › 03-B reveal and hide updates tax quantities and keeps the public quote | await page.getByRole('button', { name: /#1 RELIANCE/ }).click(); |
| 32 | 6 | e2e/flow.spec.js:62:3 › plan board › summary, timeline and inline step on desktop | await page.getByRole('button', { name: /Edit with captions/ }).click(); |
| 33 | 6 | e2e/journey.spec.js:9:3 › nine-step research journey mobile | getByLabel(/research/i).first() |
| 34 | 2 | e2e/deep-analysis-tax-checklist-portfolio.spec.js:134:1 › 03-C switching the signed-in user during a memo load clears the previous portfolio | getByRole('button', { name: /#1 RELIANCE/ }) |
| 35 | 5 | e2e/mobile-share-market-nav.spec.js:67:3 › mobile share-market menus › Kite overview keeps every header link, section tab, and overview panel on screen | expect(box.x + box.width, ${label} ends on screen).toBeLessThanOrEqual(viewport.width + 1); |
| 36 | 6 | e2e/journey.spec.js:9:3 › nine-step research journey desktop | getByLabel(/research/i).first() |
| 37 | 5 | e2e/mobile-share-market-nav.spec.js:128:3 › mobile share-market menus at 360 › Kite overview keeps header links, section tabs, and summary facts on a 360px phone | expect(box.x + box.width, ${label} ends on screen).toBeLessThanOrEqual(viewport.width + 1); |
| 38 | 2 | e2e/deep-analysis-buy-strategy-rating.spec.js:205:1 › HDFCBANK scores filed Finance figures, NII growth and price-to-book value | await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill(symbol); |
| 39 | 2 | e2e/deep-analysis-stock-forecast.spec.js:272:1 › 02-B a delayed search resolution cannot replace a later holding selection | await page.getByRole('button', { name: 'Build Stock Plan' }).click(); |
| 40 | 2 | e2e/deep-analysis-buy-strategy-rating.spec.js:241:1 › Standing shows the selected bank plus its top three scored sector peers | await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill(symbol); |
| 41 | 2 | e2e/deep-analysis-stock-forecast.spec.js:301:1 › 02-D same-ticker listings with different identities cannot share a stock plan | await page.getByRole('button', { name: 'Build Stock Plan' }).click(); |
| 42 | 3 | e2e/deep-analysis-stock-forecast.spec.js:379:1 › 05-A and 05-B distinguish the broker quote, history close and stale sizing | getByText(/Broker quote ₹861.20/) |
| 43 | 2 | e2e/deep-analysis-buy-strategy-rating.spec.js:267:1 › Standing remains populated when the peer service is unavailable | await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill(symbol); |
| 44 | 2 | e2e/deep-analysis-stock-forecast.spec.js:408:1 › 06-B stale targets stay historical and create no numeric forecast or purchase steps | await page.getByRole('button', { name: 'Build Stock Plan' }).click(); |
| 45 | 3 | e2e/deep-analysis-stock-forecast.spec.js:433:1 › 42 holdings use one saved brief batch and avoid per-holding research and quote requests | .toEqual(['HDFCBANK']); |
| 46 | 2 | e2e/deep-analysis-buy-strategy-rating.spec.js:277:1 › Standing displays actual dated Q2 FY27 bank metrics and three numerical scores | await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill(symbol); |
| 47 | 3 | e2e/deep-analysis-stock-forecast.spec.js:465:1 › Finance contains the dividend card with cash, yield rating and masked holding income | getByRole('article', { name: /^Finance rating:/ }).getByRole('article', { name: 'Dividend', exact: true }).getByText('₹24', { exact: true }) |
