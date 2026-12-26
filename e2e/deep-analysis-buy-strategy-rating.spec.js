import { test, expect } from '@playwright/test';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

const INFY_10Y = {
  symbol: 'INFY',
  sector: 'Information Technology',
  found: true,
  source: 'DUCKDB_YAHOO_CACHE',
  yearsRequested: 10,
  trading_days: 2520,
  start_date: '2016-12-26',
  end_date: '2026-12-24',
  last_raw_close: 1600,
  drawdownRecovered: true,
  cagrPct: 16.5,
  annualizedVolPct: 21.0,
  maxDrawdownPct: -24.5,
  rsi14: 54,
  sma50: 1540,
  sma200: 1460,
  sma252: 1460,
  sharpeVsRf65: 0.78,
  adv20_inr: 450e7,
  recentSeries: Array.from({ length: 220 }, (_, i) => {
    const close = 1600 - i * 1.1;
    return {
      trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      split_adj_close: close,
      raw_close: close,
      raw_high: close + 8,
      raw_low: close - 8,
    };
  }),
  fundamentals: {
    source: 'YAHOO_LIVE_FUNDAMENTALS',
    as_of_date: '2026-09-30',
    sector: 'Information Technology',
    ttm_revenue_cr: 18500,
    revenue_yoy_pct: 24.5,
    roe_pct: 24,
    opm_pct: 22,
    debt_to_equity: 0.12,
    promoter_holding_pct: 58,
    dividend_yield_pct: 1.4,
    pe: 22,
    pb: 4.1,
    interest_coverage: 18,
    current_ratio: 2.1,
  },
};

async function mockPlan(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['INFY'])));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => route.fulfill(ok(INFY_10Y)));
  await page.route('**/api/analytics/recommendations**', (route) => route.fulfill(ok({
    minRatingExclusive: 70,
    limit: 10,
    years: 10,
    count: 1,
    results: [{ symbol: 'INFY', companyName: 'Infosys Ltd', sector: 'Information Technology', overallRating: 79 }],
  })));
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false, holdings: [] })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
}

async function openInfyPlan(page, path) {
  await mockSignedIn(page);
  await mockPlan(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(path);
  await page.getByRole('tab', { name: 'Find Strong Stocks' }).click();
  await page.getByRole('button', { name: 'Gyanwire Recommendations' }).click();
  const table = page.getByRole('table').filter({ hasText: 'Overall rating' });
  await expect(table.getByText('INFY')).toBeVisible();
  await expect(table.getByText('79')).toBeVisible();
  await table.getByRole('row', { name: /INFY/ }).getByRole('button', { name: 'Open Plan' }).click();
  await expect(page.getByRole('tab', { name: 'Stock Plan & Next Steps' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Rating by core area' })).toBeVisible();
}

for (const path of ['/share-market/kite/deep-analysis', '/share-market/mcp/deep-analysis']) {
  test(`Stock Plan shows buy-strategy checks on ${path}`, async ({ page }) => {
    await openInfyPlan(page, path);
    await expect(page.getByText('Price Versus Business Value', { exact: true })).toBeVisible();
    await expect(page.getByText('Cash conversion', { exact: true })).toBeVisible();
    await expect(page.getByText('Earnings Quality', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Ease of Buying Today', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/price history and company reports/)).toBeVisible();
    await expect(page.getByLabel(/Overall rating:/)).toBeVisible();
    await expect(page.getByLabel('Score weights for this business type')).toBeVisible();
    await expect(page.getByText(/Coverage \d+ \/ \d+/).first()).toBeVisible();
  });
}

const LICI_10Y = {
  ...INFY_10Y,
  symbol: 'LICI',
  sector: 'Financial Services',
  last_raw_close: 401.5,
  fundamentals: {
    source: 'YAHOO_LIVE_FUNDAMENTALS',
    as_of_date: '2026-09-30',
    sector: 'Financial Services',
    industry: 'Insurance - Life',
    ttm_revenue_cr: 102020,
    revenue_yoy_pct: 9.8,
    roe_pct: 40.57,
    opm_pct: 6.7,
    debt_to_equity: 0,
    promoter_holding_pct: 90,
    dividend_yield_pct: 2.49,
    pe: 6.83,
    pb: 3.01,
    current_ratio: 6.601,
    quick_ratio: 1.853,
  },
};

const HDFC_10Y = {
  ...INFY_10Y,
  symbol: 'HDFCBANK',
  sector: 'Financial Services',
  last_raw_close: 1400,
  fundamentals: {
    source: 'YAHOO_LIVE_FUNDAMENTALS',
    as_of_date: '2026-09-30',
    sector: 'Financial Services',
    industry: 'Banks - Regional',
    ttm_revenue_cr: 250000,
    revenue_yoy_pct: 14,
    roe_pct: 16,
    opm_pct: 30,
    promoter_holding_pct: 0,
    pb: 3.02,
    pe: 18,
    current_ratio: 1.2,
    quick_ratio: 1.1,
  },
};

async function openSearchedPlan(page, path, symbol, payload) {
  await mockSignedIn(page);
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok([symbol])));
  await page.route('**/api/analytics/symbols/resolve**', (route) => route.fulfill(ok({
    unique: true,
    matches: [{ symbol, companyName: symbol }],
  })));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => route.fulfill(ok(payload)));
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false, holdings: [] })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(path);
  await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill(symbol);
  await page.getByRole('button', { name: 'Build Stock Plan' }).click();
  await expect(page.getByRole('heading', { name: 'Rating by core area' })).toBeVisible();
}

test('LIC Stock Plan treats zero debt as no reported debt and skips insurer cash ratios', async ({ page }) => {
  await openSearchedPlan(page, '/share-market/kite/deep-analysis', 'LICI', LICI_10Y);
  await expect(page.getByText('Cash Cycle & Hidden Liabilities', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/debt vs own money/i)).toHaveCount(0);
  await expect(page.getByText('Price Versus Business Value', { exact: true })).toBeVisible();
});

test('bank Stock Plan skips cash-cycle ratios and names the unpublished liability figures', async ({ page }) => {
  await openSearchedPlan(page, '/share-market/kite/deep-analysis', 'HDFCBANK', HDFC_10Y);
  await expect(page.getByText('Cash Cycle & Hidden Liabilities', { exact: true })).toHaveCount(0);
  await expect(page.getByText('NIM', { exact: true })).toBeVisible();
  await expect(page.getByText(/order book/i)).toHaveCount(0);
  await expect(page.getByLabel('Score weights for this business type')).toBeVisible();
});
