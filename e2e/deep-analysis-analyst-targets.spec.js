import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

const RELIANCE_10Y = {
  symbol: 'RELIANCE',
  exchange: 'NSE',
  series: 'EQ',
  listingId: 1,
  sector: 'Energy',
  found: true,
  source: 'DUCKDB_YAHOO_CACHE',
  yearsRequested: 10,
  trading_days: 2520,
  start_date: '2016-12-26',
  end_date: '2026-12-24',
  last_raw_close: 960,
  marketSession: { latestCompletedSession: '2026-12-24', asOf: '2026-12-24' },
  currentQuote: {
    status: 'ok', exchange: 'NSE', currency: 'INR', price: 960,
    session: '2026-12-24', tradedAt: '2026-12-24T10:00:00Z', retrievedAt: '2026-12-24T10:01:00Z',
    source: 'E2E fixture',
  },
  drawdownRecovered: true,
  cagrPct: 14.2,
  annualizedVolPct: 22.0,
  maxDrawdownPct: -28.0,
  rsi14: 52,
  sma50: 940,
  sma200: 910,
  sma252: 910,
  recentSeries: Array.from({ length: 220 }, (_, i) => {
    const close = 960 - i * 0.4;
    return {
      trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      split_adj_close: close,
      raw_close: close,
      raw_high: close + 8,
      raw_low: close - 8,
    };
  }),
};

async function mockDeepAnalysisPlan(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['RELIANCE'])));
  await page.route('**/api/analytics/symbols/resolve**', (route) => route.fulfill(ok({ matches: [{ symbol: 'RELIANCE', exchange: 'NSE', series: 'EQ', companyName: 'Reliance Industries Ltd', listingId: 1 }] })));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => route.fulfill(ok(RELIANCE_10Y)));
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/status', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/data', (route) => route.fulfill(ok({
    saved: true,
    results: [
      { name: 'get_holdings', ok: true, data: [{ tradingsymbol: 'RELIANCE', quantity: 10, average_price: 900, last_price: 960, pnl: 600 }] },
      { name: 'get_margins', ok: true, data: { equity: { available: { cash: 50000 }, utilised: { cash: 0 } } } },
    ],
  })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/integrations/tickertape/brief', (route) => route.fulfill(ok({
    holdings: [{
      symbol: 'RELIANCE',
      target: '966',
      low: '830',
      high: '1270',
      median: '950',
      consensus: 'Buy',
      analysts: '32',
      notes: [{ date: '2026-11-01' }],
    }],
  })));
}

test('Kite Deep Analysis shows analyst buy, hold, and sell ranges with a price rank', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysisPlan(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill('REL');
  await page.getByRole('option', { name: /RELIANCE/ }).click();

  const card = page.getByRole('region', { name: 'Analyst targets for RELIANCE' });
  await expect(card.getByRole('heading', { name: 'Analyst targets for RELIANCE' })).toBeVisible();
  await expect(card.getByText('Hold · Analyst view', { exact: true })).toBeVisible();
  await expect(card.getByText('Add range', { exact: true })).toBeVisible();
  await expect(card.getByText('₹830–₹878.18')).toBeVisible();
  await expect(card.getByText('Hold range', { exact: true })).toBeVisible();
  await expect(card.getByText('₹878.18–₹966')).toBeVisible();
  await expect(card.getByText('Review valuation', { exact: true })).toBeVisible();
  await expect(card.getByText('Above ₹966')).toBeVisible();
  await expect(card.getByText('Low', { exact: true })).toBeVisible();
  await expect(card.getByText('Mean', { exact: true })).toBeVisible();
  await expect(card.getByText('Median', { exact: true })).toBeVisible();
  await expect(card.getByText('High', { exact: true })).toBeVisible();
  await expect(card.getByText(/−13\.5%|−13\.54%/)).toBeVisible();

  await expect(page.getByRole('region', { name: 'Stock verdict and next step summary' }))
    .toContainText('Action advice is paused');
  await expect(page.getByRole('region', { name: 'Price zones for buying, holding, and reviewing valuation' }))
    .toHaveCount(0);
  await page.getByRole('heading', { name: 'Analyst targets for RELIANCE' }).click();
  await expect(card.getByText('Add range', { exact: true })).toHaveCount(0);
  await page.getByRole('heading', { name: 'Analyst targets for RELIANCE' }).click();
  await expect(card.getByText('Add range', { exact: true })).toBeVisible();
});
