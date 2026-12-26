# Deep Analysis Per-Stock Forecast Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a 1-year rise percent for the stock currently on Deep Analysis, and a fall percent only when that stock is under heavy selling pressure, anchored to published analyst targets and nudged slightly by Stock Plan growth and ranking checks.

**Architecture:** Reuse the holding brief and Stock Plan already loaded for `selectedSymbol`. A pure helper computes blend, nudge, caps, and copy. A presentational card renders the view. `StockActionPlan` places the card after the verdict hero and before analyst targets. No new API, vendor, or LLM call.

**Tech Stack:** Vue 3, Vitest, Playwright, existing `POST /api/integrations/tickertape/brief`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-25-deep-analysis-stock-forecast-design.md`
- Same page for `/share-market/kite/deep-analysis` and `/share-market/mcp/deep-analysis`
- Components never call APIs directly; go through composables -> services
- Rise nudge at most 4 percentage points; forecast price within 4% of the analyst anchor
- Fall line only when `rsi14 < 30`
- Do not invent a forecast from history when analyst targets are missing
- Hide values does not mask the forecast percentages
- Do not change Overall rating, header portfolio forecast, analyst ranges, or top-5 pills
- Page shells use `width: var(--page)`
- Do not commit unless the user asks

---

### Task 1: Forecast helper

**Files:**
- Create: `client/src/utils/deepAnalysisStockForecast.js`
- Test: `client/src/utils/__tests__/deepAnalysisStockForecast.spec.js`

**Interfaces:**
- Consumes: plan `healthChecks` and `overallRating.score`; brief `median`, `target`, `low`, `symbol`; `planSharePrice` from `deepAnalysisAnalyst.js`
- Produces: `stockForecastView({ symbol, brief, price, plan, rsi, loading, error })` returning `{ status, symbol, heading, riseLabel, fallLabel, fallNote, note, message, risePct, fallPct }`

- [ ] **Step 1: Write the failing tests**

```javascript
import { describe, expect, it } from 'vitest';
import { stockForecastView } from '../deepAnalysisStockForecast.js';

function planWith({ growth = 50, recentGrowth = 50, profitability = 50, safety = 50, overall = 50 } = {}) {
  return {
    symbol: 'HDFCBANK',
    overallRating: { score: overall },
    healthChecks: [
      { id: 'growth', score: growth, hasData: growth != null },
      { id: 'recentGrowth', score: recentGrowth, hasData: recentGrowth != null },
      { id: 'profitability', score: profitability, hasData: profitability != null },
      { id: 'safety', score: safety, hasData: safety != null },
    ],
  };
}

const brief = { symbol: 'HDFCBANK', median: '1100', target: '1120', low: '900' };

describe('stockForecastView', () => {
  it('leaves the analyst rise unchanged when the blend is 50', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: 1000,
      plan: planWith(),
      rsi: 52,
    });
    expect(view.status).toBe('ready');
    expect(view.risePct).toBeCloseTo(10, 5);
    expect(view.riseLabel).toBe('1-year forecast: +10.0%');
    expect(view.fallLabel).toBe('');
  });

  it('nudges a strong blend up and stays within 4 points and 4% of the analyst anchor', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: 1000,
      plan: planWith({ growth: 99, recentGrowth: 99, profitability: 99, overall: 99 }),
      rsi: 52,
    });
    expect(view.risePct).toBeGreaterThan(10);
    expect(view.risePct - 10).toBeLessThanOrEqual(4);
    const forecastPrice = 1000 * (1 + view.risePct / 100);
    expect(forecastPrice).toBeLessThanOrEqual(1100 * 1.04);
    expect(forecastPrice).toBeGreaterThanOrEqual(1100 * 0.96);
  });

  it('nudges a weak blend down and stays within 4 points and 4% of the analyst anchor', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: 1000,
      plan: planWith({ growth: 10, recentGrowth: 10, profitability: 10, overall: 10 }),
      rsi: 52,
    });
    expect(view.risePct).toBeLessThan(10);
    expect(10 - view.risePct).toBeLessThanOrEqual(4);
    const forecastPrice = 1000 * (1 + view.risePct / 100);
    expect(forecastPrice).toBeGreaterThanOrEqual(1100 * 0.96);
  });

  it('uses the mean target when no median exists', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', target: '1100' },
      price: 1000,
      plan: planWith(),
      rsi: 52,
    });
    expect(view.risePct).toBeCloseTo(10, 5);
  });

  it('is unavailable when median and mean are missing', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', low: '900' },
      price: 1000,
      plan: planWith(),
      rsi: 52,
    });
    expect(view.status).toBe('unavailable');
    expect(view.message).toBe('A 1-year forecast is unavailable for HDFCBANK because analyst targets were not published.');
  });

  it('is unavailable when today\'s price is missing', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: null,
      plan: planWith(),
      rsi: 52,
    });
    expect(view.status).toBe('unavailable');
    expect(view.message).toBe('A 1-year forecast is unavailable for HDFCBANK because today\'s share price is missing.');
  });

  it('shows a fall percent only when rsi14 is below 30', () => {
    const calm = stockForecastView({
      symbol: 'HDFCBANK', brief, price: 1000, plan: planWith(), rsi: 30,
    });
    const hotSell = stockForecastView({
      symbol: 'HDFCBANK', brief, price: 1000, plan: planWith({ safety: 50 }), rsi: 29,
    });
    expect(calm.fallLabel).toBe('');
    expect(hotSell.fallPct).toBeCloseTo(10, 5);
    expect(hotSell.fallLabel).toBe('If selling continues: −10.0%');
  });

  it('keeps the rise and marks the fall unavailable when selling pressure is on and no low exists', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', median: '1100' },
      price: 1000,
      plan: planWith(),
      rsi: 20,
    });
    expect(view.status).toBe('ready');
    expect(view.riseLabel).toBe('1-year forecast: +10.0%');
    expect(view.fallLabel).toBe('');
    expect(view.fallNote).toBe('Selling pressure is on, but a fall forecast is unavailable because the analyst low target was not published.');
  });

  it('shows a 0.0% fall when the published low is already at or above today\'s price', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', median: '1100', low: '1000' },
      price: 1000,
      plan: planWith(),
      rsi: 20,
    });
    expect(view.fallPct).toBe(0);
    expect(view.fallLabel).toBe('If selling continues: −0.0%');
  });

  it('ignores a brief for another symbol', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'INFY', median: '1100', low: '900' },
      price: 1000,
      plan: planWith(),
      rsi: 20,
    });
    expect(view.status).toBe('unavailable');
  });

  it('returns loading and error copy without inventing percentages', () => {
    expect(stockForecastView({ symbol: 'HDFCBANK', loading: true }).message)
      .toBe('Reading the 1-year forecast for HDFCBANK…');
    expect(stockForecastView({ symbol: 'HDFCBANK', error: 'Brief failed' }).message)
      .toBe('Brief failed');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:client -- client/src/utils/__tests__/deepAnalysisStockForecast.spec.js`
Expected: FAIL because `deepAnalysisStockForecast.js` does not exist

- [ ] **Step 3: Write the helper**

Create `client/src/utils/deepAnalysisStockForecast.js` with `stockForecastView` implementing the spec formulas, string-number parsing, blend skip rules, 4-point and 4% caps, fall only when `rsi < 30`, and the copy strings above. Use Unicode minus `−` in signed labels.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:client -- client/src/utils/__tests__/deepAnalysisStockForecast.spec.js`
Expected: PASS

---

### Task 2: Forecast card and Stock Plan wiring

**Files:**
- Create: `client/src/components/deep-analysis/StockForecastCard.vue`
- Modify: `client/src/components/deep-analysis/StockActionPlan.vue`
- Modify: `client/src/pages/tickertape/TickertapeDeepAnalysis.vue`
- Test: `client/src/components/deep-analysis/__tests__/stockForecastCard.spec.js`

**Interfaces:**
- Consumes: `stockForecastView(...)` from Task 1; `planSharePrice`; `useHoldingBrief`; `stock10Y.rsi14`
- Produces: card region `1-year forecast for {SYMBOL}` on Stock Plan

- [ ] **Step 1: Write the failing source test**

```javascript
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Deep Analysis stock forecast card', () => {
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');
  const plan = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');

  it('builds the forecast on the page and renders it from Stock Plan without fetching', () => {
    expect(page).toContain('stockForecastView');
    expect(page).toContain('useHoldingBrief');
    expect(page).not.toContain('fetchHoldingBrief');
    expect(plan).toContain('StockForecastCard');
    expect(plan).toContain('stockForecast');
  });

  it('shows rise, selling-pressure fall, loading, and unavailable copy', () => {
    const card = readFileSync(new URL('../StockForecastCard.vue', import.meta.url), 'utf8');
    expect(card).toContain('1-year forecast for');
    expect(card).toContain('If selling continues');
    expect(card).toContain('Reading the 1-year forecast');
    expect(card).toContain('analyst targets were not published');
    expect(card).toContain('Informational only. Not investment advice.');
    expect(card).not.toContain('fetchHoldingBrief');
    expect(card).not.toContain('valuesHidden');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:client -- client/src/components/deep-analysis/__tests__/stockForecastCard.spec.js`
Expected: FAIL because the card and wiring are missing

- [ ] **Step 3: Add the card and wire the page**

`StockForecastCard.vue` is presentational, matching `AnalystTargetsCard.vue` collapse behavior. `StockActionPlan.vue` accepts `stockForecast` and renders the card after the hero and before `AnalystTargetsCard` when symbols match. `TickertapeDeepAnalysis.vue` computes:

```javascript
const stockForecast = computed(() => stockForecastView({
  symbol: selectedSymbol.value,
  brief: analystBrief.value,
  price: planSharePrice(stockPlan.value, selectedSymbol.value),
  plan: stockPlan.value,
  rsi: stock10Y.value?.rsi14,
  loading: analystBriefLoading.value,
  error: analystBriefError.value,
}));
```

Pass `:stock-forecast="stockForecast"` into `StockActionPlan`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test:client -- client/src/utils/__tests__/deepAnalysisStockForecast.spec.js client/src/components/deep-analysis/__tests__/stockForecastCard.spec.js client/src/components/deep-analysis/__tests__/analystTargetsCard.spec.js`
Expected: PASS

---

### Task 3: Playwright

**Files:**
- Create: `e2e/deep-analysis-stock-forecast.spec.js`

- [ ] **Step 1: Write the Playwright spec**

Mock signed-in Kite Deep Analysis with HDFCBANK as a holding (`rsi14: 52`, median 955, last close 861.2) and INFY as a searched name (`rsi14: 24`, median 1750, low 1400, last close 1600). Assert:

- Region `1-year forecast for HDFCBANK` shows `1-year forecast:` and does not show `If selling continues`
- Search INFY, Build Stock Plan, region `1-year forecast for INFY` shows both rise and `If selling continues`
- Desktop 1280 and mobile 390
- `.account-page` width equals `--page`
- Repeat the HDFCBANK rise assertion on `/share-market/mcp/deep-analysis`

- [ ] **Step 2: Run Playwright**

Run: `npx playwright test e2e/deep-analysis-stock-forecast.spec.js e2e/deep-analysis-forecast-sell-line.spec.js e2e/deep-analysis-analyst-targets.spec.js`
Expected: PASS
