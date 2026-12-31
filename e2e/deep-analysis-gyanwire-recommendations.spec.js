import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

const RELIANCE_10Y = {
  symbol: 'RELIANCE',
  sector: 'Energy',
  found: true,
  source: 'DUCKDB_YAHOO_CACHE',
  yearsRequested: 10,
  trading_days: 2520,
  start_date: '2016-12-26',
  end_date: '2026-12-24',
  last_raw_close: 960,
  drawdownRecovered: true,
  cagrPct: 14.2,
  annualizedVolPct: 22.0,
  maxDrawdownPct: -28.0,
  rsi14: 52,
  sma50: 940,
  sma200: 910,
  sma252: 910,
  sharpeVsRf65: 0.6,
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

const INFY_10Y = {
  ...RELIANCE_10Y,
  symbol: 'INFY',
  sector: 'IT',
  last_raw_close: 1600,
  sma50: 1540,
  sma200: 1460,
  sma252: 1460,
};

async function mockDeepAnalysis(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['RELIANCE', 'INFY'])));
  await page.route('**/api/analytics/symbols/resolve**', (route) => {
    const symbol = new URL(route.request().url()).searchParams.get('q')?.toUpperCase() || 'INFY';
    return route.fulfill(ok({ unique: true, matches: [{ symbol, companyName: symbol }] }));
  });
  await page.route('**/api/analytics/stocks/**/10y**', (route) => {
    const url = route.request().url();
    route.fulfill(ok(url.includes('/INFY/') ? INFY_10Y : RELIANCE_10Y));
  });
  await page.route('**/api/analytics/screener', (route) => route.fulfill(ok({
    count: 1,
    results: [{
      symbol: 'RELIANCE',
      sector: 'Energy',
      ttm_revenue_cr: 900000,
      revenue_yoy_pct: 12,
      roe_pct: 9,
      opm_pct: 16,
      debt_to_equity: 0.4,
      promoter_holding_pct: 50,
    }],
  })));
  await page.route('**/api/analytics/recommendations**', (route) => route.fulfill(ok({
    minRatingExclusive: 70,
    limit: 10,
    years: 10,
    count: 2,
    results: [
      { symbol: 'INFY', companyName: 'Infosys Ltd', sector: 'IT', overallRating: 86 },
      { symbol: 'TCS', companyName: 'TCS Ltd', sector: 'IT', overallRating: 81 },
    ],
  })));
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false, holdings: [] })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({})));
}

async function selectStockPlan(page, symbol) {
  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill(symbol);
  const suggestion = page.getByRole('option', { name: new RegExp(`^${symbol}\\b`) });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  await expect(page.getByRole('heading', { name: 'Rating by core area' })).toBeVisible();
}

test('Find Strong Stocks shows Gyanwire Recommendations above 70 and Open Plan', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysis(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

  await page.getByRole('tab', { name: 'Find Strong Stocks' }).click();
  await expect(page.getByRole('button', { name: 'Gyanwire Recommendations' })).toBeVisible();

  const balancedRecs = page.waitForRequest((req) => req.url().includes('/api/analytics/recommendations') && req.url().includes('riskStyle=balanced'));
  await page.getByRole('button', { name: 'Gyanwire Recommendations' }).click();
  await balancedRecs;
  await expect(page.getByText('Gyanwire Overall rating above 70')).toBeVisible();
  const table = page.getByRole('table').filter({ hasText: 'Overall rating' });
  await expect(table.getByText('INFY')).toBeVisible();
  await expect(table.getByText('86')).toBeVisible();
  await expect(table.getByText('TCS')).toBeVisible();
  await expect(table.locator('tbody tr')).toHaveCount(2);

  await table.getByRole('row', { name: /INFY/ }).getByRole('button', { name: 'Open Plan' }).click();
  await expect(page.getByRole('tab', { name: 'Stock Plan & Next Steps' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('INFY').first()).toBeVisible();
});

test('changing taste on the Stock Plan makes the next recommendations load use that taste', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysis(page);
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

  await selectStockPlan(page, 'INFY');
  await page.getByRole('group', { name: 'Stock Plan filters' }).getByRole('button', { name: 'Careful & Steady' }).click();
  await page.getByRole('tab', { name: 'Find Strong Stocks' }).click();
  const carefulRecs = page.waitForRequest((req) => req.url().includes('/api/analytics/recommendations') && req.url().includes('riskStyle=careful'));
  await page.getByRole('button', { name: 'Gyanwire Recommendations' }).click();
  await carefulRecs;
  await expect(page.getByText('Gyanwire Overall rating above 70')).toBeVisible();
});

test('Open Plan from recommendations uses the 10-year Stock Plan window', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysis(page);
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

  await selectStockPlan(page, 'INFY');
  await page.getByRole('group', { name: 'Stock Plan filters' }).getByRole('button', { name: '5 years', exact: true }).click();
  await page.getByRole('tab', { name: 'Find Strong Stocks' }).click();
  await page.getByRole('button', { name: 'Gyanwire Recommendations' }).click();
  const table = page.getByRole('table').filter({ hasText: 'Overall rating' });
  await expect(table.getByText('INFY')).toBeVisible();

  const tenYear = page.waitForRequest((req) => req.url().includes('/api/analytics/stocks/INFY/10y') && req.url().includes('years=10'));
  await table.getByRole('row', { name: /INFY/ }).getByRole('button', { name: 'Open Plan' }).click();
  await tenYear;
  await expect(page.getByRole('button', { name: '10 years', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('recommendations table hides a 70 rating and never shows more than 10 rows', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysis(page);
  await page.route('**/api/analytics/recommendations**', (route) => route.fulfill(ok({
    minRatingExclusive: 70,
    limit: 10,
    years: 10,
    count: 12,
    results: [
      { symbol: 'EDGE70', companyName: 'Edge 70', sector: 'IT', overallRating: 70 },
      ...Array.from({ length: 11 }, (_, i) => ({
        symbol: `TOP${String(i + 1).padStart(2, '0')}`,
        companyName: `Top ${i + 1}`,
        sector: 'IT',
        overallRating: 90 - i,
      })),
    ],
  })));
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await page.getByRole('tab', { name: 'Find Strong Stocks' }).click();
  await page.getByRole('button', { name: 'Gyanwire Recommendations' }).click();
  const table = page.getByRole('table').filter({ hasText: 'Overall rating' });
  await expect(table.locator('tbody tr')).toHaveCount(10);
  await expect(table.getByText('EDGE70')).toHaveCount(0);
  await expect(table.getByText('70 / 100')).toHaveCount(0);
  await expect(table.getByText('TOP11')).toHaveCount(0);
});

test('an existing Find Strong Stocks preset still runs the fundamental screener', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysis(page);
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await page.getByRole('tab', { name: 'Find Strong Stocks' }).click();

  const screenerCall = page.waitForRequest((req) => req.url().includes('/api/analytics/screener') && req.method() === 'POST');
  await page.getByRole('button', { name: 'Fast-Growing Steady Companies' }).click();
  await screenerCall;
  await expect(page.getByRole('table').filter({ hasText: 'Yearly Sales (₹ Cr)' })).toBeVisible();
});

test('Gyanwire Recommendations empty state says no company is above 70', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysis(page);
  await page.route('**/api/analytics/recommendations**', (route) => route.fulfill(ok({
    minRatingExclusive: 70,
    limit: 10,
    years: 10,
    count: 0,
    results: [],
  })));
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await page.getByRole('tab', { name: 'Find Strong Stocks' }).click();
  await page.getByRole('button', { name: 'Gyanwire Recommendations' }).click();
  await expect(page.getByText('No company currently has a Gyanwire Overall rating above 70.')).toBeVisible();
  await expect(page.getByText('matching companies based on reported business numbers')).toHaveCount(0);
});

test('a failed Gyanwire Recommendations load does not keep the fundamental screener table', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysis(page);
  await page.route('**/api/analytics/recommendations**', (route) => route.fulfill({
    status: 500,
    contentType: 'application/json',
    body: JSON.stringify({ success: false, message: 'Unable to score recommendations right now.' }),
  }));
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await page.getByRole('tab', { name: 'Find Strong Stocks' }).click();
  const screener = page.getByRole('table').filter({ hasText: 'Yearly Sales (₹ Cr)' });
  await expect(screener).toBeVisible();
  await page.getByRole('button', { name: 'Gyanwire Recommendations' }).click();
  await expect(page.getByRole('alert')).toContainText('Unable to score recommendations right now.');
  await expect(screener).toHaveCount(0);
  await expect(page.getByRole('table').filter({ hasText: 'Yearly Sales' })).toHaveCount(0);
});

test('a failed recommendations reload does not keep the previous recommendations table', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysis(page);
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await page.getByRole('tab', { name: 'Find Strong Stocks' }).click();
  await page.getByRole('button', { name: 'Gyanwire Recommendations' }).click();
  await expect(page.getByRole('table').filter({ hasText: 'Overall rating' }).getByText('INFY')).toBeVisible();

  await page.route('**/api/analytics/recommendations**', (route) => route.fulfill({
    status: 500,
    contentType: 'application/json',
    body: JSON.stringify({ success: false, message: 'Unable to score recommendations right now.' }),
  }));
  await page.getByRole('button', { name: 'Gyanwire Recommendations' }).click();
  await expect(page.getByRole('alert')).toContainText('Unable to score recommendations right now.');
  await expect(page.getByRole('table').filter({ hasText: 'Overall rating' })).toHaveCount(0);
  await expect(page.getByText('matching companies based on reported business numbers')).toHaveCount(0);
});
