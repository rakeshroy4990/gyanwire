import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

function healthyStock(symbol, close, extras = {}) {
  return {
    symbol,
    sector: extras.sector || 'IT',
    found: true,
    source: 'DUCKDB_YAHOO_CACHE',
    yearsRequested: 10,
    trading_days: 2520,
    start_date: '2016-12-26',
    end_date: '2026-12-24',
    last_raw_close: close,
    drawdownRecovered: true,
    cagrPct: extras.cagrPct ?? 16.5,
    annualizedVolPct: 21.0,
    maxDrawdownPct: -24.5,
    rsi14: 54,
    sma50: extras.sma50 ?? close * 0.96,
    sma200: extras.sma200 ?? close * 0.91,
    sma252: extras.sma252 ?? close * 0.91,
    sharpeVsRf65: 0.78,
    recentSeries: Array.from({ length: 220 }, (_, i) => {
      const price = close - i * 1.1;
      return {
        trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        split_adj_close: price,
        raw_close: price,
        raw_high: price + 8,
        raw_low: price - 8,
      };
    }),
  };
}

async function mockHoldPlan(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['RELIANCE', 'INFY'])));
  await page.route('**/api/analytics/symbols/resolve**', (route) => {
    const query = new URL(route.request().url()).searchParams.get('q')
      || new URL(route.request().url()).searchParams.get('query')
      || 'INFY';
    const symbol = String(query).toUpperCase().includes('RELIANCE') ? 'RELIANCE' : 'INFY';
    return route.fulfill(ok({ unique: true, matches: [{ symbol, companyName: symbol }] }));
  });
  await page.route('**/api/analytics/stocks/**/10y**', (route) => {
    const url = route.request().url();
    return route.fulfill(ok(url.includes('/INFY/')
      ? healthyStock('INFY', 1600)
      : healthyStock('RELIANCE', 1400, { sector: 'Energy', cagrPct: 14.2, sma50: 1360, sma200: 1280, sma252: 1280 })));
  });
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/status', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/data', (route) => route.fulfill(ok({
    saved: true,
    results: [
      {
        name: 'get_holdings',
        ok: true,
        data: [
          { tradingsymbol: 'RELIANCE', quantity: 657, average_price: 1200, last_price: 1400, pnl: 131400 },
          { tradingsymbol: 'INFY', quantity: 50, average_price: 1400, last_price: 1600, pnl: 10000 },
        ],
      },
      {
        name: 'get_margins',
        ok: true,
        data: { equity: { available: { cash: 50000 }, utilised: { cash: 0 } } },
      },
    ],
  })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({})));
}

test('a right-sized holding shows Keep holding instead of a ₹0 trade amount', async ({ page }) => {
  await mockSignedIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('gyanwire.hideRupees', '0');
  });
  await mockHoldPlan(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

  await page.getByRole('list', { name: 'Top 5 portfolio holdings by invested amount' })
    .getByRole('button', { name: /^INFY(?:\s|$)/ }).click();
  await expect(page.getByText('What to do today')).toBeVisible();
  await expect(page.getByText('Keep holding', { exact: true })).toBeVisible();
  await expect(page.getByText('₹0 today (Keep holding)')).toHaveCount(0);
  await expect(page.getByText('Action today')).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText('What to do today')).toBeVisible();
  await expect(page.getByText('Keep holding', { exact: true })).toBeVisible();
});
