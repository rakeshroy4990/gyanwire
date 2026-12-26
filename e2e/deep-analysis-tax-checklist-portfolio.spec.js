import { test, expect } from '@playwright/test';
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
  await page.goto('/share-market/kite/deep-analysis');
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
