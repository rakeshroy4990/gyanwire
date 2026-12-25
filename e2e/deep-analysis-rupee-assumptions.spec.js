import { test, expect } from '@playwright/test';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

function healthyStock(years = 10) {
  return {
    symbol: 'RELIANCE',
    sector: 'Energy',
    found: true,
    source: 'DUCKDB_YAHOO_CACHE',
    yearsRequested: years,
    trading_days: years * 252,
    start_date: '2016-12-26',
    end_date: '2026-12-23',
    last_raw_close: 1400,
    drawdownRecovered: true,
    cagrPct: 14.2,
    annualizedVolPct: 22.0,
    maxDrawdownPct: -28.0,
    rsi14: 52,
    sma50: 1360,
    sma200: 1280,
    sma252: 1280,
    sharpeVsRf65: 0.62,
    adv20_inr: 800e7,
    recentSeries: Array.from({ length: 220 }, (_, i) => {
      const close = 1400 - i * 0.8;
      return {
        trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        split_adj_close: close,
        raw_close: close,
        raw_high: close + 8,
        raw_low: close - 8,
      };
    }),
  };
}

async function mockPlanApis(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/config', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['RELIANCE'])));
  await page.route('**/api/analytics/aggregations/sectors', (route) => route.fulfill(ok({ buckets: [] })));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => {
    const years = Number(new URL(route.request().url()).searchParams.get('years') || 10);
    return route.fulfill(ok(healthyStock(years)));
  });
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/integrations/tickertape/brief', (route) => route.fulfill(ok({ holdings: [] })));
}

async function openPlan(page, { hideValues = false } = {}) {
  await mockSignedIn(page);
  await page.addInitScript((hidden) => {
    localStorage.setItem('gyanwire.hideRupees', hidden ? '1' : '0');
  }, hideValues);
  await mockPlanApis(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis');
  await expect(page.getByRole('heading', { name: 'These rupee amounts use your money' })).toBeVisible();
}

test('closed rupee section shows the live budget, cash, and comfort style', async ({ page }) => {
  await openPlan(page);

  const section = page.getByRole('region', { name: 'These rupee amounts use your money' });
  await expect(section.getByText('Sized to ₹5,00,000 stock budget, ₹50,000 cash, Balanced. Change these if they are not your numbers.')).toBeVisible();
  await expect(section.getByRole('button', { name: 'Change my amounts' })).toBeVisible();
  await expect(section.getByLabel('How much money is in your stock portfolio?')).toHaveCount(0);
  await expect(page.getByText('Customize your rupee amounts')).toHaveCount(0);
});

test('opening the rupee section shows money fields and no history dropdown', async ({ page }) => {
  await openPlan(page);

  const section = page.getByRole('region', { name: 'These rupee amounts use your money' });
  await section.getByRole('button', { name: 'Change my amounts' }).click();

  await expect(section.getByText('The buy, hold, and sell ranges above are shares of these numbers. Change a field and the plan updates immediately.')).toBeVisible();
  await expect(section.getByLabel('How much money is in your stock portfolio?')).toBeVisible();
  await expect(section.getByText('Used to decide a safe rupee size for this one company.')).toBeVisible();
  await expect(section.getByLabel('How much cash can you invest right now?')).toBeVisible();
  await expect(section.getByText('A buy plan will not suggest more than this.')).toBeVisible();
  await expect(section.getByText('How much of one company feels safe?')).toBeVisible();
  await expect(section.getByText('Keep any one company under 12% of your stock budget.')).toBeVisible();
  await expect(section.getByLabel('History checked')).toHaveCount(0);
  await expect(section.getByRole('button', { name: 'Refresh prices' })).toBeVisible();
  await expect(section.getByRole('button', { name: /Apply|Update plan/i })).toHaveCount(0);
});

test('changing budget updates the plan and shows Plan updated', async ({ page }) => {
  await openPlan(page);

  const section = page.getByRole('region', { name: 'These rupee amounts use your money' });
  await section.getByRole('button', { name: 'Change my amounts' }).click();
  await section.getByLabel('How much money is in your stock portfolio?').fill('800000');

  await expect(section.getByText('Plan updated.')).toBeVisible();
  await expect(section.getByText('Sized to ₹8,00,000 stock budget, ₹50,000 cash, Balanced. Change these if they are not your numbers.')).toBeVisible();
});

test('history window lives with the verdict and reloads the selected years', async ({ page }) => {
  await openPlan(page);

  const verdict = page.getByRole('region', { name: 'Plain-English stock health breakdown' });
  await expect(verdict.getByLabel('Judge this stock using')).toBeVisible();
  await expect(verdict.getByText('Longer history includes more crashes, so growth and worst-fall scores can change.')).toBeVisible();

  const reload = page.waitForRequest((req) => req.url().includes('/api/analytics/stocks/RELIANCE/10y') && req.url().includes('years=1'));
  await verdict.getByLabel('Judge this stock using').selectOption('1');
  await reload;
});

test('hide values masks the closed rupee helper', async ({ page }) => {
  await openPlan(page, { hideValues: true });

  const section = page.getByRole('region', { name: 'These rupee amounts use your money' });
  await expect(section.getByText('Sized to your hidden stock budget, hidden cash, Balanced. Change these if they are not your numbers.')).toBeVisible();
  await expect(section.getByText('₹5,00,000')).toHaveCount(0);
  const hero = page.getByRole('region', { name: 'Stock verdict and next step summary' });
  await expect(hero.getByText('₹••••').first()).toBeVisible();
  await expect(hero.getByText('₹5,00,000')).toHaveCount(0);
  await expect(hero.getByText('₹50,000')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Plain-English stock health breakdown' }).getByLabel('Judge this stock using')).toBeVisible();
});

test('closed helper uses the same budget the plan sized with', async ({ page }) => {
  await openPlan(page);

  const section = page.getByRole('region', { name: 'These rupee amounts use your money' });
  await section.getByRole('button', { name: 'Change my amounts' }).click();
  await section.getByLabel('How much money is in your stock portfolio?').fill('1000');

  await expect(section.getByText('Sized to ₹50,000 stock budget, ₹50,000 cash, Balanced. Change these if they are not your numbers.')).toBeVisible();
  await expect(page.getByText('Rupee ranges are sized to your ₹50,000 stock budget and ₹50,000 ready cash.')).toBeVisible();
  await expect(section.getByText('₹1,000 stock budget')).toHaveCount(0);
});

test('Tickertape Deep Analysis shows the same rupee helper and history window', async ({ page }) => {
  await mockSignedIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('gyanwire.hideRupees', '0');
  });
  await mockPlanApis(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/mcp/deep-analysis');

  const section = page.getByRole('region', { name: 'These rupee amounts use your money' });
  await expect(section.getByText('Sized to ₹5,00,000 stock budget, ₹50,000 cash, Balanced. Change these if they are not your numbers.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Plain-English stock health breakdown' }).getByLabel('Judge this stock using')).toBeVisible();
});
