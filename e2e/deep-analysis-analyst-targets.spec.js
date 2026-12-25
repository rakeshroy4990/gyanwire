import { test, expect } from '@playwright/test';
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
  end_date: '2026-12-23',
  last_raw_close: 960,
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
  await page.route('**/api/analytics/stocks/**/10y**', (route) => route.fulfill(ok(RELIANCE_10Y)));
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false, holdings: [] })));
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
    }],
  })));
}

test('Kite Deep Analysis shows analyst buy, hold, and sell ranges with a price rank', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysisPlan(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis');

  const card = page.getByRole('region', { name: 'Analyst targets for RELIANCE' });
  await expect(card.getByRole('heading', { name: 'Analyst targets for RELIANCE' })).toBeVisible();
  await expect(card.getByText('Hold', { exact: true })).toBeVisible();
  await expect(card.getByText('Buying range', { exact: true })).toBeVisible();
  await expect(card.getByText('₹830–₹950')).toBeVisible();
  await expect(card.getByText('Hold range', { exact: true })).toBeVisible();
  await expect(card.getByText('₹950–₹966')).toBeVisible();
  await expect(card.getByText('Selling range', { exact: true })).toBeVisible();
  await expect(card.getByText('₹966 and above')).toBeVisible();
  await expect(card.getByText('Low', { exact: true })).toBeVisible();
  await expect(card.getByText('Mean', { exact: true })).toBeVisible();
  await expect(card.getByText('Median', { exact: true })).toBeVisible();
  await expect(card.getByText('High', { exact: true })).toBeVisible();

  const zones = page.getByRole('region', { name: 'Price zones for buying, holding, and taking profit' });
  await expect(zones.getByRole('heading', { name: 'Price Zones Map for RELIANCE' })).toBeVisible();
  await expect(zones.getByText('Today’s share price', { exact: true })).toBeVisible();
  await page.getByRole('heading', { name: 'Analyst targets for RELIANCE' }).click();
  await expect(card.getByText('Buying range', { exact: true })).toHaveCount(0);
  await page.getByRole('heading', { name: 'Analyst targets for RELIANCE' }).click();
  await expect(card.getByText('Buying range', { exact: true })).toBeVisible();
});
