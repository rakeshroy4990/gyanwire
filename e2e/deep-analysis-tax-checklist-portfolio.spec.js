import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

function stock(overrides = {}) {
  return {
    symbol: 'RELIANCE',
    sector: 'Energy',
    found: true,
    source: 'DUCKDB_YAHOO_CACHE',
    yearsRequested: 10,
    trading_days: 2471,
    start_date: '2016-12-26',
    end_date: '2026-12-24',
    last_raw_close: 1400,
    cagrPct: 14.2,
    annualizedVolPct: 22,
    maxDrawdownPct: -30,
    rsi14: 52,
    sma50: 1360,
    sma200: 1280,
    sma252: 1280,
    sharpeVsRf65: 0.26,
    recentSeries: [],
    ...overrides,
  };
}

async function openDeepAnalysis(page, { holdings, trades = [], buckets = [] } = {}) {
  await mockSignedIn(page);
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/config', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['RELIANCE'])));
  await page.route('**/api/analytics/symbols/resolve**', (route) => route.fulfill(ok({
    unique: true,
    matches: [{ symbol: 'RELIANCE', companyName: 'RELIANCE' }],
  })));
  await page.route('**/api/analytics/aggregations/sectors', (route) => route.fulfill(ok({ buckets })));
  await page.route('**/api/analytics/tax-lots', (route) => route.fulfill(ok({ lots: [], disclosure: 'Tradebook lots' })));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => route.fulfill(ok(stock())));
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/status', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/data', (route) => route.fulfill(ok({
    saved: true,
    results: [
      { name: 'get_holdings', ok: true, data: holdings },
      { name: 'get_trades', ok: true, data: trades },
      { name: 'get_margins', ok: true, data: { equity: { available: { cash: 50000 } } } },
    ],
  })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({})));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await expect(page.getByText('Long-Term Growth Power', { exact: true })).toBeVisible();
}

test('a holding with no tradebook lots shows Holding period unknown and no book-profit wording on a loss', async ({ page }) => {
  await openDeepAnalysis(page, {
    holdings: [
      { tradingsymbol: 'RELIANCE', quantity: 40, average_price: 1800, last_price: 1400, pnl: -16000 },
    ],
  });
  await expect(page.getByText('Holding period unknown').first()).toBeVisible();
  await expect(page.getByText(/book profit|profit booking|Profit-Booking/i)).toHaveCount(0);
  await expect(page.getByText('Loss').first()).toBeVisible();
  await expect(page.getByText('Four practical checks')).toHaveCount(0);
  await expect(page.getByText('Healthy size check')).toHaveCount(0);
  await expect(page.getByText('How Different Indian Sectors Are Performing')).toHaveCount(0);
});

test('Portfolio tab shows the sector table and hides an average under 3 stocks', async ({ page }) => {
  await openDeepAnalysis(page, {
    holdings: [
      { tradingsymbol: 'RELIANCE', quantity: 10, average_price: 1200, last_price: 1400, pnl: 2000 },
    ],
    buckets: [
      { sector: 'Energy', cap_tier: 'LARGE', stock_count: 2, avg_total_return_pct: 14.2, avg_ann_vol_pct: 18, total_adv20_cr: 40, top_stocks: [] },
      { sector: 'IT', cap_tier: 'LARGE', stock_count: 4, avg_total_return_pct: 11.5, avg_ann_vol_pct: 16, total_adv20_cr: 80, top_stocks: [] },
    ],
  });
  await page.getByRole('tab', { name: 'Portfolio' }).click();
  await expect(page.getByText('How Different Indian Sectors Are Performing')).toBeVisible();
  const energy = page.locator('tr', { hasText: 'Energy' }).first();
  await expect(energy).toContainText('Not available');
  await expect(energy).not.toContainText('14.2');
  const it = page.locator('tr', { hasText: 'IT' }).first();
  await expect(it).toContainText('11.5');
});

const privateHolding = {
  tradingsymbol: 'RELIANCE', quantity: 8173, average_price: 9876.54, last_price: 1400,
};

async function expectPrivateValuesHidden(page) {
  const privatePattern = /8,173|8173|9,876\.54|9876\.54|7,356|7356/;
  expect((await page.locator('body').textContent()).match(privatePattern)).toBeNull();
  const attrs = await page.locator('[title],[aria-label]').evaluateAll(elements =>
    elements.map(element => [element.title, element.getAttribute('aria-label')]).flat().join(' '),
  );
  expect(attrs.match(privatePattern)).toBeNull();
}

test('03-A hidden values stay masked across six analysis tabs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gyanwire.hideRupees', '1'));
  await openDeepAnalysis(page, { holdings: [privateHolding] });
  for (const name of [
    'Stock Plan & Next Steps', 'Portfolio', 'Find Strong Stocks',
    'Ask AI & Market Mood', 'Test a Strategy', 'Taxes & Privacy',
  ]) {
    await page.getByRole('tab', { name, exact: true }).click();
    await expectPrivateValuesHidden(page);
  }
});

test('03-B reveal and hide updates tax quantities and keeps the public quote', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gyanwire.hideRupees', '0'));
  await openDeepAnalysis(page, { holdings: [privateHolding] });
  const toggle = page.getByRole('button', { name: 'Hide values', exact: true });
  await expect(page.locator('body')).toContainText('9,876.54');
  await page.getByRole('tab', { name: 'Taxes & Privacy' }).click();
  await expect(page.locator('tbody')).toContainText('8,173');
  await toggle.click();
  await expectPrivateValuesHidden(page);
  await page.getByRole('tab', { name: 'Stock Plan & Next Steps' }).click();
  await page.getByRole('list', { name: 'Top 5 portfolio holdings by invested amount' })
    .getByRole('button', { name: /^RELIANCE(?:\s|$)/ }).click();
  await expect(page.getByText('Long-Term Growth Power', { exact: true })).toBeVisible();
  await expectPrivateValuesHidden(page);
  await expect(page.locator('body')).toContainText('₹1,400');
});

test('03-C switching the signed-in user during a memo load clears the previous portfolio', async ({ page }) => {
  await openDeepAnalysis(page, { holdings: [privateHolding] });
  const holding = page.getByRole('list', { name: 'Top 5 portfolio holdings by invested amount' })
    .getByRole('button', { name: /^RELIANCE(?:\s|$)/ });
  await expect(holding).toBeVisible();
  await page.getByRole('tab', { name: 'Ask AI & Market Mood' }).click();

  let releaseMemo;
  const pendingMemo = new Promise(resolve => { releaseMemo = resolve; });
  await page.route('**/api/analytics/deep-memo', async route => {
    await pendingMemo;
    await route.fulfill(ok({ executiveSummary: 'Previous account memo' }));
  });
  const requested = page.waitForRequest('**/api/analytics/deep-memo');
  await page.getByRole('button', { name: 'Write Full Summary' }).click();
  await requested;

  await page.route('**/api/integrations/kite/data', route => route.fulfill(ok({
    saved: true,
    results: [{ name: 'get_holdings', ok: true, data: [] }],
  })));
  await page.evaluate(async () => {
    const { useAuthSessionStore } = await import('/src/stores/authSession.store.js');
    useAuthSessionStore().applyProfile({ userId: 'different-fixture-user' }, { persist: false });
  });
  const memoResponse = page.waitForResponse('**/api/analytics/deep-memo');
  releaseMemo();
  await memoResponse;
  await expect(page.getByRole('list', { name: 'Top 5 portfolio holdings by invested amount' })
    .getByRole('button', { name: /^RELIANCE(?:\s|$)/ })).toHaveCount(0);
  await expect(page.getByText('Previous account memo')).toHaveCount(0);
});
