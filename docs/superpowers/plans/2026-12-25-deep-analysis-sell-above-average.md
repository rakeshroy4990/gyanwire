# Deep Analysis sell-above-average Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owned weak-stock sell steps wait for a bounce back to the person’s average buy price, unless they turn on **I am willing to sell below my average**.

**Architecture:** `buildDeepAnalysisPlan` accepts `allowSellBelowAverage` (default `false`). When the holding is owned, the verdict is caution, average price is known, and live price is below that average, wait mode rewrites the sell action and step triggers. `TickertapeDeepAnalysis` holds the in-memory toggle and passes it into the plan. `StockActionPlan` renders the toggle and does not compute prices.

**Tech Stack:** Vue 3, Vitest, Playwright.

## Global Constraints

- Same page for `/share-market/kite/deep-analysis` and `/share-market/tickertape/deep-analysis`.
- Wait mode only for owned + caution + known average + live price below average + toggle off.
- Overweight trims, buy, add, hold, and avoid plans stay unchanged.
- Toggle is page memory only; switching stocks turns it off.
- No API, database, env var, or LLM call.
- Components never call APIs directly.
- Page shells keep `width: var(--page)`.
- Do not commit unless the user asks.

---

### Task 1: Plan engine wait mode

**Files:**
- Modify: `client/src/utils/deepAnalysisPlan.js`
- Modify: `client/src/utils/__tests__/deepAnalysisPlan.spec.js`

**Interfaces:**
- Consumes: `holding.averagePrice`, `holding.price`, `allowSellBelowAverage`
- Produces: `buildDeepAnalysisPlan({ ..., allowSellBelowAverage = false })` returning `plan.waitForAverageAvailable` (boolean) and wait-mode `action` / `nextSteps` when waiting

- [ ] **Step 1: Write the failing tests**

Add to `client/src/utils/__tests__/deepAnalysisPlan.spec.js`:

```javascript
  it('waits for the average buy price before selling an owned weak stock that is below cost', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock({
        symbol: 'LICI',
        last_raw_close: 401.5,
        sma50: 401.75,
        sma200: 410.11,
        sma252: 410.11,
        cagrPct: -0.74,
      }),
      holding: { symbol: 'LICI', quantity: 760, price: 401.5, averagePrice: 402, value: 305140 },
      totalPortfolioInr: 2000000,
      cashAvailableInr: 100000,
    });

    expect(plan.verdict.code).toBe('caution');
    expect(plan.waitForAverageAvailable).toBe(true);
    expect(plan.action.code).toBe('sell');
    expect(plan.action.badge).toBe('Wait for your average');
    expect(plan.action.title).toMatch(/Wait to sell LICI until the price is back at your average/);
    expect(plan.action.subtitle).toMatch(/₹402/);
    expect(plan.nextSteps[0].actionLabel).toBe('Wait, then sell first slice');
    expect(plan.nextSteps[0].triggerPrice).toBe(402);
    expect(plan.nextSteps[0].triggerText).toBe('At or above ₹402');
    expect(plan.nextSteps[0].triggerText).not.toMatch(/401\.50/);
    expect(plan.nextSteps[1].triggerPrice).toBeGreaterThanOrEqual(402);
  });

  it('restores sell-now triggers when the person allows selling below average', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock({
        symbol: 'LICI',
        last_raw_close: 401.5,
        sma50: 401.75,
        sma200: 410.11,
        sma252: 410.11,
        cagrPct: -0.74,
      }),
      holding: { symbol: 'LICI', quantity: 760, price: 401.5, averagePrice: 402, value: 305140 },
      totalPortfolioInr: 2000000,
      cashAvailableInr: 100000,
      allowSellBelowAverage: true,
    });

    expect(plan.waitForAverageAvailable).toBe(true);
    expect(plan.nextSteps[0].actionLabel).toBe('Sell first slice');
    expect(plan.nextSteps[0].triggerText).toMatch(/Near ₹401\.50 or higher/);
  });

  it('keeps sell-now steps when the owned weak stock is already at or above average', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, averagePrice: 200, value: 44000 },
      totalPortfolioInr: 500000,
    });

    expect(plan.waitForAverageAvailable).toBe(false);
    expect(plan.nextSteps[0].actionLabel).toBe('Sell first slice');
    expect(plan.nextSteps[0].triggerText).toMatch(/Near ₹220 or higher/);
  });

  it('keeps sell-now steps when average buy price is missing', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, value: 44000 },
      totalPortfolioInr: 500000,
    });

    expect(plan.waitForAverageAvailable).toBe(false);
    expect(plan.nextSteps[0].triggerText).toMatch(/Near ₹220 or higher/);
  });
```

Update the existing owned WEAKCO test so sell-now assertions pass `allowSellBelowAverage: true`, and add that the default call waits:

```javascript
    const ownedWait = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, averagePrice: 300, value: 44000 },
      totalPortfolioInr: 500000,
      taxLot: { symbol: 'WEAKCO', holdingDays: 330, taxBucket: 'STCG (<=365d)', daysToLtcg: 36 },
    });
    expect(ownedWait.action.code).toBe('sell');
    expect(ownedWait.nextSteps[0].triggerText).toBe('At or above ₹300');

    const owned = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, averagePrice: 300, value: 44000 },
      totalPortfolioInr: 500000,
      taxLot: { symbol: 'WEAKCO', holdingDays: 330, taxBucket: 'STCG (<=365d)', daysToLtcg: 36 },
      allowSellBelowAverage: true,
    });
```

Keep the existing `owned.action.code`, `amountRange`, and tax-note assertions on the toggle-on plan.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run client/src/utils/__tests__/deepAnalysisPlan.spec.js`

Expected: FAIL because wait-mode copy and `waitForAverageAvailable` are missing, and LICI Step 1 still says `Near ₹401.50 or higher`.

- [ ] **Step 3: Implement wait mode in the plan engine**

In `buildDeepAnalysisPlan`, add `allowSellBelowAverage = false` to the argument list.

After `avgBuyPrice` is computed:

```javascript
  const waitForAverageAvailable = Boolean(
    owned
    && verdictCode === 'caution'
    && avgBuyPrice != null
    && avgBuyPrice > 0
    && currentPrice > 0
    && currentPrice < avgBuyPrice,
  );
  const waitingForAverage = waitForAverageAvailable && !allowSellBelowAverage;
```

Inside the owned caution branch, keep rupee slice math. Then:

```javascript
      const firstTrigger = waitingForAverage ? avgBuyPrice : priceZones.currentPrice;
      const bounceTrigger = roundPrice(currentPrice * 1.05);
      const secondTrigger = waitingForAverage
        ? Math.max(bounceTrigger || 0, avgBuyPrice)
        : bounceTrigger;
```

When `waitingForAverage`:

- `action.badge = 'Wait for your average'`
- `action.title = \`Wait to sell ${symbol} until the price is back at your average\``
- `action.subtitle = \`Today’s price (${formatPricePlain(currentPrice)}) is below your average buy price (${formatPricePlain(avgBuyPrice)}). Selling now would lock in a loss. Wait for a bounce to ${formatPricePlain(avgBuyPrice)} before selling the first slice.\``
- Step 1 label `Wait, then sell first slice`, timing `When price is back at your average`, trigger `At or above ${formatPricePlain(avgBuyPrice)}`, share counts from `sharesRange(..., avgBuyPrice)`, why `Selling below your average would lock in a loss. Wait until the price is back to what you paid.`
- Step 2 trigger uses `secondTrigger`; if `secondTrigger > bounceTrigger`, why names the average
- Step 2 share counts use `secondTrigger`
- Keep `action.code = 'sell'`
- Keep the 1-year-average skip rule and safety-floor skip rule

When not waiting, keep today’s sell-now copy.

Return `waitForAverageAvailable` on the plan object.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run client/src/utils/__tests__/deepAnalysisPlan.spec.js`

Expected: PASS

---

### Task 2: Toggle on the Stock Plan page

**Files:**
- Modify: `client/src/pages/tickertape/TickertapeDeepAnalysis.vue`
- Modify: `client/src/components/deep-analysis/StockActionPlan.vue`
- Modify: `client/src/components/deep-analysis/__tests__/analystTargetsCard.spec.js` or create `client/src/components/deep-analysis/__tests__/sellBelowAverageToggle.spec.js`

**Interfaces:**
- Consumes: `plan.waitForAverageAvailable`, `allowSellBelowAverage`
- Produces: page ref `allowSellBelowAverage`, emit `update:allowSellBelowAverage`

- [ ] **Step 1: Write the failing source tests**

Create `client/src/components/deep-analysis/__tests__/sellBelowAverageToggle.spec.js`:

```javascript
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Deep Analysis sell-below-average toggle', () => {
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');
  const plan = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');

  it('keeps the toggle in page memory and passes it into the plan builder', () => {
    expect(page).toContain('allowSellBelowAverage');
    expect(page).toContain('allowSellBelowAverage: allowSellBelowAverage.value');
    expect(page).toMatch(/watch\(\s*selectedSymbol/);
    expect(plan).toContain('I am willing to sell below my average');
    expect(plan).toContain('Off means sell steps wait until the price is back at your average buy price.');
    expect(plan).toContain('waitForAverageAvailable');
    expect(plan).toContain('update:allowSellBelowAverage');
    expect(plan).not.toContain('buildDeepAnalysisPlan');
  });
});
```

- [ ] **Step 2: Run the source test to verify it fails**

Run: `npx vitest run client/src/components/deep-analysis/__tests__/sellBelowAverageToggle.spec.js`

Expected: FAIL because the toggle copy is missing.

- [ ] **Step 3: Wire the toggle**

In `TickertapeDeepAnalysis.vue`:

```javascript
const allowSellBelowAverage = ref(false);

watch(selectedSymbol, () => {
  allowSellBelowAverage.value = false;
});
```

Pass `allowSellBelowAverage: allowSellBelowAverage.value` into `buildDeepAnalysisPlan`.

On `StockActionPlan`:

```vue
:allow-sell-below-average="allowSellBelowAverage"
@update:allow-sell-below-average="allowSellBelowAverage = $event"
```

In `StockActionPlan.vue`, add prop `allowSellBelowAverage` and emit `update:allowSellBelowAverage`. Next to **Your Exact Next Steps**, when `plan.waitForAverageAvailable`:

```vue
<label class="avg-sell-toggle">
  <input
    type="checkbox"
    :checked="allowSellBelowAverage"
    @change="emit('update:allowSellBelowAverage', $event.target.checked)"
  >
  <span>I am willing to sell below my average</span>
</label>
<p class="avg-sell-toggle__help">Off means sell steps wait until the price is back at your average buy price.</p>
```

Keep the control inside the existing card. Do not set a smaller page `max-width`.

- [ ] **Step 4: Run the source test and plan tests**

Run: `npx vitest run client/src/components/deep-analysis/__tests__/sellBelowAverageToggle.spec.js client/src/utils/__tests__/deepAnalysisPlan.spec.js`

Expected: PASS

---

### Task 3: Playwright coverage

**Files:**
- Create: `e2e/deep-analysis-sell-above-average.spec.js`

**Interfaces:**
- Consumes: mocked signed-in Kite holdings with LICI average 402 and last price 401.50, plus a weak LICI 10y payload
- Produces: browser proof that Step 1 waits for ₹402 until the toggle is on

- [ ] **Step 1: Write the failing Playwright spec**

```javascript
import { test, expect } from '@playwright/test';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

const LICI_10Y = {
  symbol: 'LICI',
  sector: 'Insurance',
  found: true,
  source: 'YAHOO_LIVE',
  yearsRequested: 10,
  trading_days: 1140,
  start_date: '2022-05-17',
  end_date: '2026-12-24',
  last_raw_close: 401.5,
  drawdownRecovered: true,
  cagrPct: -0.74,
  annualizedVolPct: 28.29,
  maxDrawdownPct: -39.18,
  rsi14: 44.02,
  sma50: 401.75,
  sma200: 406.52,
  sma252: 410.11,
  sharpeVsRf65: -0.26,
  recentSeries: Array.from({ length: 220 }, (_, i) => {
    const close = 401.5 + i * 0.05;
    return {
      trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      split_adj_close: close,
      raw_close: close,
      raw_high: close + 2,
      raw_low: close - 2,
    };
  }),
};

async function mockLiciPlan(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['LICI'])));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => route.fulfill(ok(LICI_10Y)));
  await page.route('**/api/integrations/kite/status', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/data', (route) => route.fulfill(ok({
    results: [{
      name: 'get_holdings',
      ok: true,
      data: [{
        tradingsymbol: 'LICI',
        quantity: 760,
        average_price: 402,
        last_price: 401.5,
        pnl: -380,
      }],
    }],
  })));
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({})));
}

test('owned LICI below average waits for ₹402 until selling below average is allowed', async ({ page }) => {
  await mockSignedIn(page);
  await mockLiciPlan(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis');

  const steps = page.getByRole('region', { name: 'Step-by-step next actions' });
  await expect(steps.getByText('At or above ₹402')).toBeVisible();
  await expect(steps.getByText('Near ₹401.50 or higher')).toHaveCount(0);
  const toggle = steps.getByLabel('I am willing to sell below my average');
  await expect(toggle).toBeVisible();
  await toggle.check();
  await expect(steps.getByText('Near ₹401.50 or higher')).toBeVisible();
});
```

Register `/status` and `/data` before the catch-all `kite/**` route.

- [ ] **Step 2: Run Playwright to verify it fails before UI wiring if Task 2 is incomplete; after Task 2 it should pass**

Run: `npx playwright test e2e/deep-analysis-sell-above-average.spec.js`

Expected after Tasks 1–2: PASS

- [ ] **Step 3: Fix mock or selectors if the page never sees the holding**

If the plan loads RELIANCE first, wait for LICI from the top holding. Confirm `initializeWhenSignedIn` prefers `topHoldings[0].symbol`.

---

### Task 4: Verify the live page and related tests

**Files:**
- Test: `client/src/utils/__tests__/deepAnalysisPlan.spec.js`
- Test: `e2e/deep-analysis-sell-above-average.spec.js`
- Test: `e2e/deep-analysis-guide.spec.js`

- [ ] **Step 1: Run unit and e2e checks**

```bash
npx vitest run client/src/utils/__tests__/deepAnalysisPlan.spec.js client/src/components/deep-analysis/__tests__/sellBelowAverageToggle.spec.js
npx playwright test e2e/deep-analysis-sell-above-average.spec.js e2e/deep-analysis-guide.spec.js
```

Expected: PASS

- [ ] **Step 2: Browser-check the signed-in LICI plan if the local session is available**

Open `http://localhost:5180/share-market/kite/deep-analysis`, open LICI, confirm Step 1 is **At or above ₹402** with the toggle off, then turn the toggle on and confirm **Near ₹401.50 or higher**. If the browser session is signed out, record that Playwright was the substitute.
