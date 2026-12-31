import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

const HDFC_10Y = {
  symbol: 'HDFCBANK',
  sector: 'Banks',
  found: true,
  source: 'YAHOO_LIVE',
  yearsRequested: 10,
  trading_days: 2200,
  start_date: '2016-12-26',
  end_date: '2026-12-24',
  last_raw_close: 861.2,
  drawdownRecovered: true,
  cagrPct: 12.6,
  annualizedVolPct: 23,
  maxDrawdownPct: -41,
  rsi14: 54,
  sma50: 800.61,
  sma200: 807.93,
  sma252: 807.93,
  sharpeVsRf65: 0.4,
  recentSeries: Array.from({ length: 220 }, (_, i) => ({
    trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
    split_adj_close: 861.2,
    raw_close: 861.2,
    raw_high: i === 0 ? 1006.4 : 865,
    raw_low: i === 10 ? 669.2 : 854,
  })),
};

const INFY_10Y = {
  ...HDFC_10Y,
  symbol: 'INFY',
  sector: 'IT',
  last_raw_close: 1600,
  sma50: 1540,
  sma200: 1460,
  sma252: 1460,
  cagrPct: 16.5,
  recentSeries: Array.from({ length: 220 }, (_, i) => ({
    trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
    split_adj_close: 1600,
    raw_close: 1600,
    raw_high: 1608,
    raw_low: 1592,
  })),
};

const BRIEFS = {
  HDFCBANK: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270', consensus: 'Buy', analysts: '40', notes: [{ date: '2026-10-19' }] },
  INFY: { symbol: 'INFY', target: '1800', median: '1750', low: '1400', high: '2100', consensus: 'Buy', analysts: '32', notes: [{ date: '2026-11-01' }] },
};

async function mockForecastPlan(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['HDFCBANK', 'INFY'])));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => {
    const url = route.request().url();
    return route.fulfill(ok(url.includes('/INFY/') ? INFY_10Y : HDFC_10Y));
  });
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/status', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/data', (route) => route.fulfill(ok({
    saved: true,
    results: [{
      name: 'get_holdings',
      ok: true,
      data: [
        { tradingsymbol: 'HDFCBANK', quantity: 100, average_price: 711.67, last_price: 861.2, pnl: 14953 },
        { tradingsymbol: 'INFY', quantity: 436, average_price: 1400, last_price: 1600, pnl: 87200 },
      ],
    }],
  })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/integrations/tickertape/brief', (route) => {
    const symbols = route.request().postDataJSON()?.symbols || [];
    return route.fulfill(ok({
      holdings: symbols.map((symbol) => BRIEFS[symbol]).filter(Boolean),
    }));
  });
}

test('HDFCBANK profit-booking uses the analyst sell line and the header shows the portfolio forecast', async ({ page }) => {
  await mockSignedIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('gyanwire.hideRupees', '0');
  });
  await mockForecastPlan(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

  const forecast = page.getByRole('complementary', { name: 'Portfolio 1Y forecast' });
  await expect(forecast.getByText('Portfolio 1Y forecast')).toBeVisible();
  await expect(forecast.getByText('+9.54%')).toBeVisible();
  await expect(forecast.getByText(/Based on 2 of 2 stocks/)).toBeVisible();

  const heading = page.locator('.deep-analysis__head > div');
  const headingBox = await heading.boundingBox();
  const forecastBox = await forecast.boundingBox();
  expect(headingBox).toBeTruthy();
  expect(forecastBox).toBeTruthy();
  expect(Math.abs(headingBox.y - forecastBox.y)).toBeLessThanOrEqual(1);

  await page.getByRole('list', { name: 'Top 5 portfolio holdings by invested amount' })
    .getByRole('button', { name: /^HDFCBANK(?:\s|$)/ }).click();
  await expect(page.getByRole('heading', { name: 'Analyst targets for HDFCBANK' })).toBeVisible();

  const zones = page.getByRole('region', { name: 'Price zones for buying, holding, and reviewing valuation' });
  await expect(zones.getByText('₹973 – ₹1,270')).toBeVisible();
  await expect(zones.getByText('₹1,005 – ₹1,085')).toHaveCount(0);

  const steps = page.getByRole('region', { name: 'Step-by-step next actions' });
  await expect(page.getByRole('heading', { name: 'No size trim is needed for HDFCBANK today' })).toBeVisible();
  await expect(steps.getByText('At or above ₹973')).toHaveCount(0);
  await expect(steps.getByText('At or above ₹1,005')).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(forecast.getByText('Portfolio 1Y forecast')).toBeVisible();
  await expect(zones.getByText('₹973 – ₹1,270')).toBeVisible();
  const width = await page.locator('.account-page').evaluate((el) => {
    const used = getComputedStyle(el).width;
    const probe = document.createElement('div');
    probe.style.width = 'var(--page)';
    document.body.appendChild(probe);
    const token = getComputedStyle(probe).width;
    probe.remove();
    return { used, token };
  });
  expect(width.used).toBe(width.token);
});
