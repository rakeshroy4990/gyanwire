import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockSignedIn } from './fixtures/mockApi.js';
import { readFileSync } from 'node:fs';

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

for (const path of ['/share-market/kite/deep-analysis?layout=classic', '/share-market/mcp/deep-analysis?layout=classic']) {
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

async function openSearchedPlan(page, path, symbol, payload, peers = null) {
  await mockSignedIn(page);
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok([symbol])));
  await page.route('**/api/analytics/symbols/resolve**', (route) => route.fulfill(ok({
    unique: true,
    matches: [{ symbol, companyName: symbol }],
  })));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => route.fulfill(ok(payload)));
  if (peers !== null) await page.route('**/api/analytics/stocks/peers?**', route => {
    if (peers === 'error') return route.fulfill({ status: 503, json: { success: false } });
    return route.fulfill(ok(peers));
  });
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false, holdings: [] })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(path);
  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill(symbol);
  const suggestion = page.getByRole('option', { name: new RegExp(`^${symbol}\\b`) });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  await expect(page.getByRole('heading', { name: 'Rating by core area' })).toBeVisible({ timeout: 15000 });
}

test('LIC Stock Plan treats zero debt as no reported debt and skips insurer cash ratios', async ({ page }) => {
  await openSearchedPlan(page, '/share-market/kite/deep-analysis?layout=classic', 'LICI', LICI_10Y);
  await expect(page.getByText('Cash Cycle & Hidden Liabilities', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/debt vs own money/i)).toHaveCount(0);
  await expect(page.getByText('Price Versus Business Value', { exact: true })).toBeVisible();
});

test('bank Stock Plan skips cash-cycle ratios and names the unpublished liability figures', async ({ page }) => {
  await openSearchedPlan(page, '/share-market/kite/deep-analysis?layout=classic', 'HDFCBANK', HDFC_10Y);
  await expect(page.getByText('Cash Cycle & Hidden Liabilities', { exact: true })).toHaveCount(0);
  await expect(page.getByText('NIM', { exact: true })).toBeVisible();
  await expect(page.getByText(/order book/i)).toHaveCount(0);
  await expect(page.getByLabel('Score weights for this business type')).toBeVisible();
});

test('HDFCBANK shows price evidence and explains why the company rating is unavailable', async ({ page }) => {
  await openSearchedPlan(page, '/share-market/kite/deep-analysis?layout=classic', 'HDFCBANK', {
    ...HDFC_10Y,
    marketSession: { asOf: '2026-12-26T06:30:00Z', latestCompletedSession: '2026-12-24' },
    fundamentals: {
      ...HDFC_10Y.fundamentals,
      roa_pct: 1.6,
      promoter_holding_pct: 0.31,
      promoter_holding_change_1y: 0,
    },
  });
  const overall = page.getByLabel('Overall rating: Not enough data', { exact: true });
  await expect(overall.getByText('Not enough data', { exact: true })).toHaveCount(1);
  await expect(overall).toContainText(/\d+ of \d+ applicable checks scored/);
  await expect(overall).toContainText('confirmed publication dates');
  await expect(page.getByRole('article', { name: /Price & risk rating: \d+ out of 100/ })).toBeVisible();
  await expect(page.getByText('Needs at least 3 comparable peers', { exact: true })).toBeVisible();
  await expect(page.getByText(/Safe total holding size/)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Step-by-step next actions' })).toHaveCount(0);
});

test('HDFCBANK scores filed Finance figures, NII growth and price-to-book value', async ({ page }) => {
  const [filing] = JSON.parse(readFileSync(new URL('../gyanwire-server/src/main/resources/analytics/issuer-filings.json', import.meta.url)));
  const metricEvidence = Object.fromEntries(Object.keys(filing.metrics).map((key) => [key, {
    period: filing.period,
    publishedAt: filing.publishedAt,
    source: filing.source,
    sourceUrl: filing.metricSourceUrls[key] ?? filing.sourceUrl,
  }]));
  await openSearchedPlan(page, '/share-market/kite/deep-analysis?layout=classic', 'HDFCBANK', {
    ...HDFC_10Y,
    sector: 'NSE/BSE',
    last_raw_close: 859.8,
    marketSession: { asOf: '2026-12-26T06:30:00Z', latestCompletedSession: '2026-12-24' },
    currentQuote: {
      status: 'ok', exchange: 'NSE', currency: 'INR', price: 859.8,
      session: '2026-12-24', tradedAt: '2026-12-24T10:00:00Z',
      retrievedAt: '2026-12-24T10:01:00Z', source: 'TEST_FIXTURE',
    },
    fundamentals: { source: filing.source, as_of_date: filing.period, ...filing.metrics, metricEvidence },
  });
  const finance = page.getByRole('article', { name: /^Finance rating: 81 out of 100/ });
  await expect(finance.getByText('Coverage 7 / 7')).toBeVisible();
  for (const value of ['3.16%', '39.1%', '1.78%', '1.11%', '0.37%', '17.1%', '31.6%']) {
    await expect(finance.getByText(value, { exact: true })).toBeVisible();
  }
  await expect(finance.getByRole('link', { name: 'View filing for ROA' })).toHaveAttribute('href', filing.metricSourceUrls.roa_pct);
  await expect(finance.getByText('Not available', { exact: true })).toHaveCount(0);
  const growth = page.getByRole('article', { name: /^Growth rating:/ });
  await expect(growth.getByText('₹34,620 crore · +9.7% YoY', { exact: true })).toBeVisible();
  await expect(growth.getByRole('img', { name: 'NII: 55 out of 100', exact: true })).toBeVisible();
  const value = page.getByRole('article', { name: /^Value rating: 28 out of 100/ });
  await expect(value.getByText('P/B 2.27 · ROE 13.5%', { exact: true })).toBeVisible();
  await expect(value.getByText(/ROE-based reference P\/B 1\.25/)).toBeVisible();
  await expect(value.getByRole('link', { name: 'View filing for Price Versus Business Value' }))
    .toHaveAttribute('href', filing.metricSourceUrls.book_value_per_share);
  for (const [label, score] of [['Cost-to-income', 84], ['NNPA', 84], ['CET1', 86], ['CASA', 60]]) {
    await expect(finance.getByRole('img', { name: `${label}: ${score} out of 100`, exact: true })).toBeVisible();
  }
  await expect(page.getByLabel(/Overall rating: \d+ out of 100/)).toBeVisible();
});

test('Standing shows the selected bank plus its top three scored sector peers', async ({ page }) => {
  const bank = (symbol, roa) => ({
    symbol, found: true, fundamentals: {
      source: 'TEST_FIXTURE', as_of_date: '2026-09-30', sector: 'Financial Services',
      industry: 'Banks - Regional', roa_pct: roa,
    },
  });
  await openSearchedPlan(page, '/share-market/kite/deep-analysis?layout=classic', 'HDFCBANK', {
    ...HDFC_10Y, fundamentals: { ...HDFC_10Y.fundamentals, roa_pct: 1.5 },
  }, [
    bank('ICICIBANK', 2.5), bank('AXISBANK', 0.85), bank('KOTAKBANK', 0.5),
    bank('YESBANK', 0.1), { ...bank('NOTABANK', 9), fundamentals: {
      source: 'TEST_FIXTURE', as_of_date: '2026-09-30', sector: 'Technology', industry: 'Software', roa_pct: 9,
    } },
  ]);
  const comparison = page.getByRole('table').filter({ hasText: 'Quality score' });
  await expect(comparison.getByRole('row')).toHaveCount(5);
  await expect(comparison.getByRole('row').nth(1)).toContainText('HDFCBANK');
  await expect(comparison.getByRole('row').nth(2)).toContainText('ICICIBANK');
  await expect(comparison.getByRole('row').nth(3)).toContainText('AXISBANK');
  await expect(comparison.getByRole('row').nth(4)).toContainText('KOTAKBANK');
  await expect(comparison).not.toContainText('NOTABANK');
  await expect(comparison).not.toContainText('YESBANK');
});

test('Standing keeps the selected bank visible when the peer service is unavailable', async ({ page }) => {
  await openSearchedPlan(page, '/share-market/kite/deep-analysis?layout=classic', 'HDFCBANK', HDFC_10Y, 'error');
  await expect(page.getByText('HDFCBANK · No common peer scoring panel yet. Company observations are not a relative rank.'))
    .toBeVisible();
  await expect(page.locator('.standing-table')).toHaveCount(0);
});

test('Standing displays actual dated Q2 FY27 bank metrics and three numerical scores', async ({ page }) => {
  const filings = JSON.parse(readFileSync(new URL('../gyanwire-server/src/main/resources/analytics/issuer-filings.json', import.meta.url)));
  const asStock = filing => ({
    symbol: filing.symbol, found: true,
    fundamentals: {
      sector: filing.sector, industry: filing.industry, source: filing.source, as_of_date: filing.period,
      ...filing.metrics,
      metricEvidence: Object.fromEntries(Object.keys(filing.metrics).map(key => [key, {
        period: filing.period, publishedAt: filing.publishedAt, source: filing.source,
        sourceUrl: filing.metricSourceUrls[key] ?? filing.sourceUrl,
      }])),
    },
  });
  const selected = asStock(filings.find(row => row.symbol === 'HDFCBANK'));
  await openSearchedPlan(page, '/share-market/kite/deep-analysis?layout=classic', 'HDFCBANK', {
    ...HDFC_10Y, ...selected, last_raw_close: 859.8,
    marketSession: { asOf: '2026-12-26T06:30:00Z', latestCompletedSession: '2026-12-24' },
  }, filings.filter(row => row.symbol !== 'HDFCBANK').map(asStock));
  const comparison = page.getByRole('table').filter({ hasText: 'Quality score' });
  await expect(comparison.getByRole('row')).toHaveCount(5);
  await expect(comparison.getByRole('row', { name: /HDFCBANK/ })).toContainText('79/100');
  const evidence = page.locator('.standing-details');
  await evidence.getByText('Reported metrics and sources', { exact: true }).click();
  await expect(evidence.locator('.standing-evidence').filter({ hasText: 'ICICIBANK' })).toContainText('NIM: 4.18%');
  await expect(evidence.locator('.standing-evidence').filter({ hasText: 'KOTAKBANK' })).toContainText('NIM: 4.31%');
  await expect(evidence.locator('.standing-evidence').filter({ hasText: 'AXISBANK' })).toContainText('NIM: 3.36%');
  await expect(evidence.getByRole('link', { name: 'Source for ICICIBANK NIM' })).toBeVisible();
});
