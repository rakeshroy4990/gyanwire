# Buy-strategy Overall rating Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Stock Plan Overall rating, and Gyanwire Recommendations, score every stock-level buy factor in `docs/superpowers/specs/2026-12-25-buy-strategy-ranking-design.md`.

**Architecture:** Extract new check builders into `client/src/utils/deepAnalysisBuyChecks.js` and a matching Java helper. `buildHealthChecks` / `StockPlanRating` add those checks, new weights, and the two caps. Yahoo mapping and `MarketAnalyticsService.findFundamentals` supply the new fields. Stock Plan already renders `plan.healthChecks`.

**Tech Stack:** Vue 3, Vitest, Playwright, Spring Boot, JUnit.

## Global Constraints

- Same Overall rating on Stock Plan and Recommendations; Java must match JavaScript fixtures.
- Recommendations stay `> 70`, top 10, 10-year history.
- Missing valuation or valuation score `< 45` caps the rating at 70.
- No new vendor, Flyway migration, env var, or LLM call.
- One Spring constructor; update wiring tests if `MarketAnalyticsService` gains a collaborator.
- Components never call APIs directly.
- Do not commit unless the user asks.

---

### Task 1: JavaScript buy-strategy checks, weights, and caps

**Files:**
- Create: `client/src/utils/deepAnalysisBuyChecks.js`
- Create: `client/src/utils/__tests__/deepAnalysisBuyChecks.spec.js`
- Modify: `client/src/utils/deepAnalysisPlan.js`
- Modify: `client/src/utils/__tests__/deepAnalysisPlan.spec.js`

**Interfaces:**
- Produces: `isFinancialSector(sector)`, `buildBuyStrategyChecks({ stock, currentPrice, recent })`, `OVERALL_RATING_WEIGHTS`, `applyRatingCaps(score, checks)`
- Check ids: `valuation`, `earningsQuality`, `balanceSheet`, `ownership`, `buyability`

- [ ] Write failing tests for financial P/B 3.02 scoring below 45, missing valuation `hasData: false`, non-financial WC days, interest coverage on both sectors, and plan cards.
- [ ] Run `npx vitest run client/src/utils/__tests__/deepAnalysisBuyChecks.spec.js client/src/utils/__tests__/deepAnalysisPlan.spec.js` and confirm failure.
- [ ] Implement the spec bands, weights, and caps. Keep existing check formulas.
- [ ] Re-run the same Vitest files until green. Update healthy-stock fixtures with fair `pe`/`pb` where a score above 70 is required.

### Task 2: Java port and fixtures

**Files:**
- Create: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/StockPlanBuyChecks.java`
- Modify: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/StockPlanRating.java`
- Modify: `gyanwire-server/src/test/resources/stock-plan-rating-fixtures.json`
- Modify: `gyanwire-server/src/test/java/com/gyanwire/analytics/market/StockPlanRatingTest.java`
- Modify: `gyanwire-server/src/test/java/com/gyanwire/analytics/market/GyanwireRecommendationsServiceTest.java`

- [ ] Add fixtures: fair non-financial `> 70`, ICICI-like `<= 70`, missing valuation capped at 70, expensive valuation capped at 70, price-only capped at 70.
- [ ] Generate `expectedScore` from the JavaScript helper.
- [ ] Port checks, weights, and caps. Run `./gradlew test --tests com.gyanwire.analytics.market.StockPlanRatingTest --tests com.gyanwire.analytics.market.GyanwireRecommendationsServiceTest`.

### Task 3: Yahoo mapping and fundamentals merge

**Files:**
- Modify: `gyanwire-server/src/main/java/com/gyanwire/stocks/YahooChartService.java`
- Modify: `gyanwire-server/src/test/java/com/gyanwire/stocks/YahooChartServiceTest.java`
- Modify: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/MarketAnalyticsService.java`
- Create: `gyanwire-server/src/test/java/com/gyanwire/analytics/market/MarketAnalyticsFundamentalsMergeTest.java`
- Modify: constructors in `Phase1bPipelineAndMcpTest` and wiring tests if the constructor changes.

- [ ] Failing Yahoo test maps `pe`, `pb`, interest coverage, and working-capital days.
- [ ] Add quoteSummary statement modules and extra keys. Treat cached fundamentals without `pe` and `pb` as incomplete.
- [ ] Merge lake + Yahoo overlay + Tickertape `pe`/`pb` fallback. Keep one constructor via `ObjectProvider<FundamentalsService>`.
- [ ] Run Yahoo, merge, and Spring context tests.

### Task 4: Stock Plan cards and Playwright

**Files:**
- Modify: `e2e/deep-analysis-gyanwire-recommendations.spec.js`
- Create or modify: `e2e/deep-analysis-buy-strategy-rating.spec.js`

- [ ] Mock a 10y payload with `pe`/`pb` and assert Stock Plan shows Valuation.
- [ ] Keep Recommendations `> 70` / top 10. Cover Kite and Tickertape routes.

### Task 5: Verification

- [ ] `npx vitest run client/src/utils/__tests__/deepAnalysisBuyChecks.spec.js client/src/utils/__tests__/deepAnalysisPlan.spec.js`
- [ ] `cd gyanwire-server && ./gradlew test --tests com.gyanwire.analytics.market.StockPlanRatingTest --tests com.gyanwire.analytics.market.GyanwireRecommendationsServiceTest --tests com.gyanwire.stocks.YahooChartServiceTest --tests com.gyanwire.analytics.market.MarketAnalyticsFundamentalsMergeTest --tests com.gyanwire.analytics.Phase4RagLedgerAndFullWiringSpringContextTest`
- [ ] Playwright with `PLAYWRIGHT_BROWSERS_PATH=/Users/rakeshroy/Library/Caches/ms-playwright`
- [ ] Restart API if needed. Live-check ICICI Bank Overall rating and one fair compounder on Deep Analysis.
