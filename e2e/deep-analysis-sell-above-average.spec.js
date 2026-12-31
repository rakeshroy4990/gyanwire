import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

const LICI_10Y = {
  symbol: 'LICI',
  sector: 'Insurance',
  found: true,
  source: 'YAHOO_LIVE',
  yearsRequested: 10,
  trading_days: 1140,
  start_date: '2022-05-17',
  end_date: '2026-12-24',
  last_raw_close: 401.5,
  drawdownRecovered: true,
  cagrPct: -0.74,
  annualizedVolPct: 28.29,
  maxDrawdownPct: -39.18,
  rsi14: 44.02,
  sma50: 401.75,
  sma200: 406.52,
  sma252: 410.11,
  sharpeVsRf65: -0.26,
  recentSeries: Array.from({ length: 220 }, (_, i) => {
    const close = 401.5 + i * 0.05;
    return {
      trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      split_adj_close: close,
      raw_close: close,
      raw_high: close + 2,
      raw_low: close - 2,
    };
  }),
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

async function mockLiciPlan(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['LICI', 'INFY'])));
  await page.route('**/api/analytics/symbols/resolve**', (route) => route.fulfill(ok({
    unique: true,
    matches: [{ symbol: 'INFY', companyName: 'Infosys Ltd' }],
  })));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => {
    const url = route.request().url();
    if (url.includes('/INFY/')) {
      return route.fulfill(ok({ ...LICI_10Y, symbol: 'INFY', sector: 'IT', last_raw_close: 1600, cagrPct: 16.5, sma50: 1540, sma200: 1460, sma252: 1460, rsi14: 54 }));
    }
    return route.fulfill(ok(LICI_10Y));
  });
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/status', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/data', (route) => route.fulfill(ok({
    saved: true,
    results: [{
      name: 'get_holdings',
      ok: true,
      data: [{
        tradingsymbol: 'LICI',
        quantity: 760,
        average_price: 402,
        last_price: 401.5,
        pnl: -380,
      }],
    }],
  })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({})));
}

test('owned LICI below average waits for ₹402 until selling below average is allowed', async ({ page }) => {
  await mockSignedIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('gyanwire.hideRupees', '0');
  });
  await mockLiciPlan(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

  const steps = page.getByRole('region', { name: 'Step-by-step next actions' });
  await expect(steps.getByText('At today’s price ₹401.50')).toBeVisible();
  await expect(steps.getByText('At or above ₹402')).toHaveCount(0);
  await expect(steps.getByLabel('I am willing to sell below my average')).toHaveCount(0);
  await expectPageWidthToken(page);
});

test('opening another stock turns the sell-below-average toggle off', async ({ page }) => {
  await mockSignedIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('gyanwire.hideRupees', '0');
  });
  await mockLiciPlan(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

  const steps = page.getByRole('region', { name: 'Step-by-step next actions' });
  await expect(steps.getByText('At today’s price ₹401.50')).toBeVisible();
  await expect(steps.getByLabel('I am willing to sell below my average')).toHaveCount(0);

  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill('INFY');
  const suggestion = page.getByRole('option', { name: /^INFY\b/ });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  await expect(page.getByText('INFY · Infosys Ltd')).toBeVisible();

  await page.getByRole('list', { name: 'Top 5 portfolio holdings by invested amount' })
    .getByRole('button', { name: /^LICI(?:\s|$)/ }).click();
  await expect(steps.getByText('At today’s price ₹401.50')).toBeVisible();
  await expect(steps.getByLabel('I am willing to sell below my average')).toHaveCount(0);
});

test('Tickertape Deep Analysis uses the same wait-for-average sell steps', async ({ page }) => {
  await mockSignedIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('gyanwire.hideRupees', '0');
  });
  await mockLiciPlan(page);
  await page.route('**/api/integrations/tickertape/status', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/tickertape/data', (route) => route.fulfill(ok({
    saved: true,
    results: [{
      name: 'get_holdings',
      ok: true,
      data: [{
        symbol: 'LICI',
        quantity: 760,
        averagePrice: 402,
        lastPrice: 401.5,
        value: 305140,
        pnl: -380,
      }],
    }],
  })));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/share-market/mcp/deep-analysis?layout=classic');

  const steps = page.getByRole('region', { name: 'Step-by-step next actions' });
  await expect(steps.getByText('At today’s price ₹401.50')).toBeVisible();
  await expect(steps.getByLabel('I am willing to sell below my average')).toHaveCount(0);
  await expectPageWidthToken(page);
});
