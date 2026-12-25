# Gyanwire Recommendations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Find Strong Stocks preset that lists the top 10 companies whose Stock Plan Overall rating is more than 70.

**Architecture:** Extract the Overall rating from `buildDeepAnalysisPlan` into a pure JS helper. Port that helper to Java. A new `@Service` scores every locally priced symbol, keeps ratings strictly above 70, and returns at most 10 rows from `GET /api/analytics/recommendations`. The Deep Analysis page loads that list through the existing composable → service path.

**Tech Stack:** Vue 3, Vitest, Playwright, Spring Boot, JUnit, DuckDB lake.

## Global Constraints

- Same page for `/share-market/kite/deep-analysis` and `/share-market/tickertape/deep-analysis`.
- Rating is Stock Plan `overallRating.score` on 10-year history, history close as price, filings when present, peer rank when the scoreboard has a row.
- Keep a company only when rating is strictly greater than 70. Sort rating desc, then symbol A–Z. Cap at 10.
- Skip `found !== true` and unadjusted `DUCKDB_LAKE` with no broker price.
- Universe: distinct symbols from price lake, Yahoo cache, and fundamentals parquet, query bound 5000. No NSE catalog walk. No Yahoo fetch for a name with no local price history.
- Components never call APIs directly. JWTs stay in httpOnly cookies. No new env var, Flyway migration, LLM call, or vendor.
- New `@Service` has exactly one constructor. Update `QuantAnalyticsController` and a Spring context smoke test in the same change.
- Do not change the Stock Plan formula, the three existing presets, or the Ask AI top-ranked table.

---

### Task 1: Extract the JavaScript Overall rating helper

**Files:**
- Modify: `client/src/utils/deepAnalysisPlan.js`
- Test: `client/src/utils/__tests__/deepAnalysisPlan.spec.js`

**Interfaces:**
- Produces: `overallRatingFromStock(stock, scoreRow = null)` → `{ eligible: boolean, score: number|null }`
- `buildDeepAnalysisPlan` must keep using the same integer score.

- [ ] **Step 1: Write the failing test**

Add to `deepAnalysisPlan.spec.js`:

```javascript
import { overallRatingFromStock } from '../deepAnalysisPlan.js';

it('overallRatingFromStock matches the Stock Plan overall rating', () => {
  const stock = healthyStock({
    fundamentals: {
      ttm_revenue_cr: 18500,
      revenue_yoy_pct: 24.5,
      roe_pct: 24.0,
      opm_pct: 22.0,
      debt_to_equity: 0.12,
      promoter_holding_pct: 58.0,
      dividend_yield_pct: 1.4,
      inorganic_ma_flag: false,
    },
  });
  const plan = buildDeepAnalysisPlan({ stock, holding: null, totalPortfolioInr: 1000000, cashAvailableInr: 100000 });
  expect(overallRatingFromStock(stock).eligible).toBe(true);
  expect(overallRatingFromStock(stock).score).toBe(plan.overallRating.score);
});

it('overallRatingFromStock skips unadjusted lake history without a broker price', () => {
  expect(overallRatingFromStock(healthyStock({ source: 'DUCKDB_LAKE' }))).toEqual({ eligible: false, score: null });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run client/src/utils/__tests__/deepAnalysisPlan.spec.js`
Expected: FAIL because `overallRatingFromStock` is not exported.

- [ ] **Step 3: Write minimal implementation**

Export `overallRatingFromStock` from `deepAnalysisPlan.js`. It must:
- return `{ eligible: false, score: null }` when `!stock?.found` or source is `DUCKDB_LAKE`
- otherwise compute the same health-check scores, weights, skipped checks, and 1–99 clamp as `buildDeepAnalysisPlan`
- include peer rank only when `scoreRow.compositeScore` is a number

Refactor `buildDeepAnalysisPlan` to use that helper for `overallScore` so the two cannot drift. Keep verdict labels and the rest of the plan unchanged.

- [ ] **Step 4: Run tests**

Run: `npx vitest run client/src/utils/__tests__/deepAnalysisPlan.spec.js`
Expected: PASS

---

### Task 2: Port the rating to Java and match JS fixtures

**Files:**
- Create: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/StockPlanRating.java`
- Create: `gyanwire-server/src/test/java/com/gyanwire/analytics/market/StockPlanRatingTest.java`
- Create: `gyanwire-server/src/test/resources/stock-plan-rating-fixtures.json`

**Interfaces:**
- Produces: `StockPlanRating.score(Map<String,Object> stock, Map<String,Object> scoreRow)` → `Integer` or `null` when ineligible
- Fixture JSON objects include `stock`, optional `scoreRow`, and `expectedScore` copied from `overallRatingFromStock`

- [ ] **Step 1: Write the failing test**

`StockPlanRatingTest` loads the fixture file and asserts each Java score equals `expectedScore`. Include:
- strong name with filings, rating > 70
- weak name, rating ≤ 70
- price-only name with filings missing
- name with scoreboard peer-rank row
- `DUCKDB_LAKE` payload, expected `null`

- [ ] **Step 2: Run test to verify it fails**

Run: `cd gyanwire-server && ./gradlew test --tests com.gyanwire.analytics.market.StockPlanRatingTest`
Expected: FAIL because `StockPlanRating` does not exist.

- [ ] **Step 3: Generate fixture expected scores from JS, then port**

Run a Node snippet that imports `overallRatingFromStock` and writes the fixture file with expected scores.

Port one-year average resolution, health-check scores, weights, skipped checks, and the 1–99 clamp. Use `Math.round` the same way as JS `Math.round`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd gyanwire-server && ./gradlew test --tests com.gyanwire.analytics.market.StockPlanRatingTest`
Expected: PASS. If any fixture differs, fix Java, not the JS expected score.

---

### Task 3: Recommendations service, endpoint, and wiring

**Files:**
- Create: `gyanwire-server/src/main/java/com/gyanwire/analytics/market/GyanwireRecommendationsService.java`
- Create: `gyanwire-server/src/test/java/com/gyanwire/analytics/market/GyanwireRecommendationsServiceTest.java`
- Create: `gyanwire-server/src/test/java/com/gyanwire/analytics/api/GyanwireRecommendationsControllerTest.java`
- Modify: `gyanwire-server/src/main/java/com/gyanwire/analytics/api/QuantAnalyticsController.java`
- Modify: `gyanwire-server/src/test/java/com/gyanwire/analytics/api/SymbolResolveControllerTest.java`
- Modify: `gyanwire-server/src/test/java/com/gyanwire/analytics/Phase4RagLedgerAndFullWiringSpringContextTest.java`

**Interfaces:**
- Produces: `GyanwireRecommendationsService.recommend()` → map with `minRatingExclusive=70`, `limit=10`, `years=10`, `count`, `results`
- Each result: `symbol`, `companyName`, `sector`, `overallRating`
- Controller: `GET /api/analytics/recommendations`

- [ ] **Step 1: Write failing service and controller tests**

Service tests with mocked `MarketAnalyticsService` and `MultiFactorScoringService`:
- drops rating 70 and keeps 71
- sorts by rating desc, then symbol
- caps at 10
- skips a symbol whose `analyze10YStock` throws
- returns `count: 0` and empty `results` when none qualify

Controller tests:
- unsigned → 401
- signed → recommendations shape from the service

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd gyanwire-server && ./gradlew test --tests com.gyanwire.analytics.market.GyanwireRecommendationsServiceTest --tests com.gyanwire.analytics.api.GyanwireRecommendationsControllerTest`
Expected: FAIL because the service and endpoint do not exist.

- [ ] **Step 3: Implement service and endpoint**

`GyanwireRecommendationsService` one constructor:
`MarketAnalyticsService`, `MultiFactorScoringService`, `DuckDbEngine`, `LakeCatalogRepository`, `LakeStorage`, `HistoricalPriceBackfillService`, `AnalyticsProperties`

Universe query: distinct uppercase symbols from active prices parquet, Yahoo cache parquet, and fundamentals parquet, `MAX_API_ROWS`. Skip a symbol with no local price history instead of calling Yahoo for a missing name. Call `analyze10YStock(symbol, 10)` only for locally priced names. Load scoreboard once with `computeScoreboard(LocalDate.now(), Set.of())`. Score with `StockPlanRating`. Filter `> 70`, sort, cap 10.

Add controller method with `requireAuthenticatedUser()`. Add the service to the controller constructor. Import the service in `Phase4RagLedgerAndFullWiringSpringContextTest`. Update `SymbolResolveControllerTest` constructor call.

- [ ] **Step 4: Run wiring and unit tests**

Run: `cd gyanwire-server && ./gradlew test --tests com.gyanwire.analytics.market.GyanwireRecommendationsServiceTest --tests com.gyanwire.analytics.api.GyanwireRecommendationsControllerTest --tests com.gyanwire.analytics.Phase4RagLedgerAndFullWiringSpringContextTest --tests com.gyanwire.analytics.api.SymbolResolveControllerTest --tests com.gyanwire.analytics.market.StockPlanRatingTest`
Expected: PASS

---

### Task 4: Client list on Find Strong Stocks

**Files:**
- Modify: `client/src/services/analytics.service.js`
- Modify: `client/src/composables/useQuantAnalytics.js`
- Modify: `client/src/composables/__tests__/useQuantAnalytics.spec.js`
- Modify: `client/src/pages/tickertape/TickertapeDeepAnalysis.vue`
- Create: `e2e/deep-analysis-gyanwire-recommendations.spec.js`

**Interfaces:**
- Produces: `fetchGyanwireRecommendations()` → `GET /api/analytics/recommendations`
- Composable: `recommendationsResult`, `loadGyanwireRecommendations()`, cleared by `reset()`

- [ ] **Step 1: Write failing composable and e2e tests**

Composable: mock `fetchGyanwireRecommendations`, call `loadGyanwireRecommendations`, expect the payload stored; `reset()` clears it.

Playwright:
- Find Strong Stocks shows button **Gyanwire Recommendations**
- tap shows at most 10 rows, each Overall rating > 70
- **Open Plan** opens Stock Plan for that symbol
- existing preset **Fast-Growing Steady Companies** still calls `/api/analytics/screener`

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run client/src/composables/__tests__/useQuantAnalytics.spec.js`
Run: `npx playwright test e2e/deep-analysis-gyanwire-recommendations.spec.js`
Expected: FAIL because the button and loader do not exist.

- [ ] **Step 3: Implement client path**

Add the service function, composable state, and page UI:
- fourth preset button **Gyanwire Recommendations**
- recommendations table columns: Company, Sector, Overall rating, Next Step
- copy: companies with a Gyanwire Overall rating above 70, highest first; open the full Stock Plan before buying
- empty copy: no company currently has a Gyanwire Overall rating above 70
- existing preset or Find Stocks returns to the fundamental screener table
- `onTabSelect('screener')` still loads the default screener until the person taps recommendations

- [ ] **Step 4: Run client tests**

Run: `npx vitest run client/src/composables/__tests__/useQuantAnalytics.spec.js client/src/utils/__tests__/deepAnalysisPlan.spec.js`
Run: `npx playwright test e2e/deep-analysis-gyanwire-recommendations.spec.js e2e/deep-analysis-guide.spec.js`
Expected: PASS

---

### Task 5: Verify the live page

- [ ] Restart the API if the new endpoint is not loaded.
- [ ] Sign in on `http://localhost:5180/share-market/kite/deep-analysis`, open Find Strong Stocks, tap **Gyanwire Recommendations**, confirm at most 10 rows with rating > 70, Open Plan, and that an old preset still works.
- [ ] Repeat the recommendations tap on `/share-market/tickertape/deep-analysis`.
