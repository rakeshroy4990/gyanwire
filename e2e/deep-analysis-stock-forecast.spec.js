import { test, expect } from '@playwright/test';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

function series(close) {
  return Array.from({ length: 220 }, (_, i) => ({
    trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
    split_adj_close: close,
    raw_close: close,
    raw_high: close + 8,
    raw_low: close - 8,
  }));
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
  recentSeries: series(861.2),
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
  rsi14: 24,
  recentSeries: series(1600),
};

const RELIANCE_10Y = {
  ...HDFC_10Y,
  symbol: 'RELIANCE',
  sector: 'Energy',
  last_raw_close: 960,
  sma50: 940,
  sma200: 910,
  sma252: 910,
  cagrPct: 14.2,
  rsi14: 52,
  recentSeries: series(960),
};

const BRIEFS = {
  HDFCBANK: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270', consensus: 'Buy', analysts: '40', notes: [{ date: '2026-10-19' }] },
  INFY: { symbol: 'INFY', target: '1800', median: '1750', low: '1400', high: '2100', consensus: 'Buy', analysts: '32', notes: [{ date: '2026-11-01' }] },
  RELIANCE: { symbol: 'RELIANCE', target: '1100', median: '1080', low: '900', high: '1300', consensus: 'Buy', analysts: '28', notes: [{ date: '2026-11-01' }] },
};

async function expectPageWidthToken(page) {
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
}

async function mockForecastPlan(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['HDFCBANK', 'INFY', 'RELIANCE'])));
  await page.route('**/api/analytics/symbols/resolve**', (route) => route.fulfill(ok({
    unique: true,
    matches: [{ symbol: 'INFY', companyName: 'Infosys Ltd' }],
  })));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => {
    const url = route.request().url();
    if (url.includes('/INFY/')) return route.fulfill(ok(INFY_10Y));
    if (url.includes('/RELIANCE/')) return route.fulfill(ok(RELIANCE_10Y));
    return route.fulfill(ok(HDFC_10Y));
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
      ],
    }],
  })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/integrations/tickertape/brief', (route) => {
    const symbols = route.request().postDataJSON()?.symbols || [];
    return route.fulfill(ok({
      holdings: symbols.map((symbol) => BRIEFS[String(symbol).toUpperCase()]).filter(Boolean),
    }));
  });
}

test('Deep Analysis shows a 1-year rise forecast, and a fall forecast only under heavy selling pressure', async ({ page }) => {
  await mockSignedIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('gyanwire.hideRupees', '0');
  });
  await mockForecastPlan(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis');

  const hdfc = page.getByRole('region', { name: '1-year forecast for HDFCBANK' });
  await expect(hdfc.getByRole('heading', { name: '1-year forecast for HDFCBANK' })).toBeVisible();
  await expect(hdfc.getByText(/^[+−-]\d+\.\d%$/)).toBeVisible();
  await expect(hdfc.getByText(/If selling continues/)).toHaveCount(0);
  await expect(hdfc.getByText('Informational only. Not investment advice.')).toBeVisible();
  await expect(hdfc.getByRole('button')).toHaveCount(0);
  await expect(hdfc.getByText('Published analyst 1-year targets, adjusted slightly with this stock’s growth and ranking checks.')).toHaveCount(0);
  const forecastBox = await hdfc.boundingBox();
  const analystBox = await page.getByRole('region', { name: 'Analyst targets for HDFCBANK' }).boundingBox();
  expect(forecastBox).toBeTruthy();
  expect(analystBox).toBeTruthy();
  expect(forecastBox.y).toBeLessThan(analystBox.y);
  await expectPageWidthToken(page);

  await page.getByLabel('Or search any Indian stock (symbol or company name — matches your full portfolio)').fill('INFY');
  await page.getByRole('button', { name: 'Build Stock Plan' }).click();

  const infy = page.getByRole('region', { name: '1-year forecast for INFY' });
  await expect(infy.getByRole('heading', { name: '1-year forecast for INFY' })).toBeVisible();
  await expect(infy.getByText(/^[+−-]\d+\.\d%$/)).toBeVisible();
  await expect(infy.getByText(/If selling continues: −\d+\.\d%/)).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(infy.getByText(/^[+−-]\d+\.\d%$/)).toBeVisible();
  await expect(infy.getByText(/If selling continues: −\d+\.\d%/)).toBeVisible();
  await expectPageWidthToken(page);
});

test('Deep Analysis shows loading and unavailable forecast copy without inventing a percent', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  let releaseBrief;
  const briefGate = new Promise((resolve) => {
    releaseBrief = resolve;
  });
  await page.route('**/api/integrations/tickertape/brief', async (route) => {
    await briefGate;
    return route.fulfill(ok({
      holdings: [{ symbol: 'HDFCBANK', low: '830', high: '1270' }],
    }));
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis');

  const forecast = page.getByRole('region', { name: '1-year forecast for HDFCBANK' });
  await expect(forecast.getByText('Reading the 1-year forecast for HDFCBANK…')).toBeVisible();
  await expect(forecast.getByText(/^[+−-]\d+\.\d%$/)).toHaveCount(0);
  releaseBrief();
  await expect(forecast.getByText('A 1-year forecast is unavailable for HDFCBANK because analyst targets were not published.')).toBeVisible();
  await expect(forecast.getByText(/^[+−-]\d+\.\d%$/)).toHaveCount(0);
});

test('Tickertape Deep Analysis shows the same per-stock 1-year forecast', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  await page.route('**/api/integrations/tickertape/status', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/tickertape/data', (route) => route.fulfill(ok({
    saved: true,
    results: [{
      name: 'get_holdings',
      ok: true,
      data: [{
        symbol: 'HDFCBANK',
        quantity: 100,
        averagePrice: 711.67,
        lastPrice: 861.2,
        value: 86120,
        pnl: 14953,
      }],
    }],
  })));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/mcp/deep-analysis');

  const forecast = page.getByRole('region', { name: '1-year forecast for HDFCBANK' });
  await expect(forecast.getByText(/^[+−-]\d+\.\d%$/)).toBeVisible();
  await expect(forecast.getByText(/If selling continues/)).toHaveCount(0);
  await expectPageWidthToken(page);
});
