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
    first_tr_close: 100,
    last_tr_close: 250,
    last_raw_close: 250,
    drawdownRecovered: true,
    cagrPct: 9.6,
    annualizedVolPct: 22,
    maxDrawdownPct: -30,
    rsi14: 52,
    sma50: 240,
    sma200: 220,
    sma252: 220,
    sharpeVsRf65: 0.26,
    sharpeRiskFreeRatePct: 6.5,
    nifty50ReturnPct: 11.2,
    nifty50StartDate: '2016-12-26',
    nifty50EndDate: '2026-12-24',
    sectorIndexReturnPct: null,
    sectorIndexLabel: null,
    recentSeries: Array.from({ length: 220 }, (_, i) => {
      const close = 250 - i * 0.2;
      return {
        trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        split_adj_close: close,
        raw_close: close,
        raw_high: close + 4,
        raw_low: close - 4,
      };
    }),
    ...overrides,
  };
}

async function openPlan(page, payload) {
  await mockSignedIn(page);
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/config', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['RELIANCE'])));
  await page.route('**/api/analytics/symbols/resolve**', (route) => route.fulfill(ok({
    unique: true,
    matches: [{ symbol: 'RELIANCE', companyName: 'RELIANCE' }],
  })));
  await page.route('**/api/analytics/aggregations/sectors', (route) => route.fulfill(ok({ buckets: [] })));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => route.fulfill(ok(payload)));
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false, holdings: [] })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/integrations/tickertape/brief', (route) => route.fulfill(ok({ holdings: [] })));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill('RELIANCE');
  const suggestion = page.getByRole('option', { name: /^RELIANCE\b/ });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  await expect(page.getByText('Long-Term Growth Power', { exact: true })).toBeVisible();
}

test('Stock Plan shows the N-year return, Nifty 50 comparison, and Sharpe label', async ({ page }) => {
  await openPlan(page, stock());
  await expect(page.getByText(/Nifty 50:/)).toBeVisible();
  await expect(page.getByText(/Nifty 50: \+11\.2% a year over the same window/)).toBeVisible();
  await expect(page.getByText(/Sector index: Not available/)).toBeVisible();
  await expect(page.getByText(/Sharpe ratio 0\.26, using a 6\.5% risk-free rate over 10 years/).first()).toBeVisible();
  await expect(page.getByText('extra-return score')).toHaveCount(0);
});

test('Stock Plan hides a 10-year return when the stock has only 8 months of prices', async ({ page }) => {
  await openPlan(page, stock({
    yearsRequested: 10,
    trading_days: 160,
    start_date: '2026-04-24',
    end_date: '2026-12-24',
    first_tr_close: 100,
    last_tr_close: 140,
    last_raw_close: 140,
    cagrPct: 48.2,
    nifty50ReturnPct: null,
    nifty50StartDate: null,
    nifty50EndDate: null,
  }));
  const growth = page.locator('article.check-card').filter({ hasText: 'Long-Term Growth Power' });
  await expect(growth.getByRole('img', { name: /Actual return only — no growth score/ })).toBeVisible();
  await expect(growth.getByText('+40.0% total return (observed window)', { exact: true })).toBeVisible();
  await expect(page.getByText('48.2%')).toHaveCount(0);
  await expect(page.getByText(/Sharpe ratio 0\./)).toHaveCount(0);
  await expect(page.getByText('The Sharpe ratio is not available for this stock yet.')).toBeVisible();
});
