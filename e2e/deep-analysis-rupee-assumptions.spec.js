import { test, expect } from './fixtures/deepAnalysisTest.js';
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
    end_date: '2026-12-24',
    last_raw_close: 1400,
    drawdownRecovered: true,
    cagrPct: 14.2,
    annualizedVolPct: 30.0,
    maxDrawdownPct: -35.0,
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
    fundamentals: {
      sector: 'Energy',
      pe: 22,
      pb: 2.1,
      ttm_revenue_cr: 18500,
      revenue_yoy_pct: 12,
      roe_pct: 14,
      opm_pct: 16,
      debt_to_equity: 0.4,
      promoter_holding_pct: 50,
    },
  };
}

async function mockPlanApis(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/config', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['RELIANCE', 'INFY'])));
  await page.route('**/api/analytics/symbols/resolve**', (route) => {
    const query = new URL(route.request().url()).searchParams.get('q')
      || new URL(route.request().url()).searchParams.get('query')
      || 'RELIANCE';
    const symbol = String(query).toUpperCase().includes('INFY') ? 'INFY' : 'RELIANCE';
    return route.fulfill(ok({ unique: true, matches: [{ symbol, companyName: symbol }] }));
  });
  await page.route('**/api/analytics/aggregations/sectors', (route) => route.fulfill(ok({ buckets: [] })));
  await page.route('**/api/analytics/stocks/**/10y**', (route) => {
    const years = Number(new URL(route.request().url()).searchParams.get('years') || 10);
    return route.fulfill(ok(healthyStock(years)));
  });
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/integrations/tickertape/brief', (route) => route.fulfill(ok({ holdings: [] })));
}

async function openPlan(page, path = '/share-market/kite/deep-analysis?layout=classic') {
  await mockSignedIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('gyanwire.hideRupees', '0');
  });
  await mockPlanApis(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(path);
  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill('RELIANCE');
  const suggestion = page.getByRole('option', { name: /^RELIANCE\b/ });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  await expect(page.getByRole('group', { name: 'Stock Plan filters' })).toBeVisible();
}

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

test('old rupee and verdict sections are gone and filters sit above the plan', async ({ page }) => {
  await openPlan(page);

  await expect(page.getByRole('heading', { name: 'These rupee amounts use your money' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Why We Gave This Verdict (Every Number Explained Simply)' })).toHaveCount(0);
  await expect(page.getByLabel('How much money is in your stock portfolio?')).toHaveCount(0);
  await expect(page.getByLabel('How much cash can you invest right now?')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Change my amounts' })).toHaveCount(0);
  await expect(page.getByText(/stock budget|ready cash|available cash/i)).toHaveCount(0);

  const filters = page.getByRole('group', { name: 'Stock Plan filters' });
  await expect(filters.getByRole('button', { name: '10 years' })).toHaveAttribute('aria-pressed', 'true');
  await expect(filters.getByRole('button', { name: '5 years', exact: true })).toBeVisible();
  await expect(filters.getByRole('button', { name: '3 years' })).toBeVisible();
  await expect(filters.getByRole('button', { name: '1 year' })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'Careful & Steady' })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'Balanced' })).toHaveAttribute('aria-pressed', 'true');
  await expect(filters.getByRole('button', { name: 'Growth-Focused' })).toBeVisible();
  await expect(filters.getByText('Keep any one company under 12% of your portfolio.')).toBeVisible();
  await expect(page.getByText('Rupee ranges follow the taste you picked above.')).toBeVisible();
  await expect(page.getByText('Rupee ranges follow your connected portfolio')).toHaveCount(0);
});

test('the Stock Plan shows core area ratings and the verdict drawer still opens', async ({ page }) => {
  await openPlan(page);

  await expect(page.getByRole('heading', { name: 'Rating by core area' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Growth', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Finance' })).toHaveCount(0);
  await expect(page.getByLabel(/Growth rating: \d+ out of 100/)).toBeVisible();
  await expect(page.getByText('Long-Term Growth Power', { exact: true })).toBeVisible();
  await expect(page.getByText('Price Calmness & Drop Risk', { exact: true })).toBeVisible();
  await expect(page.getByText('NIM')).toHaveCount(0);
  await expect(page.getByText('Order book')).toHaveCount(0);
  const ratingCard = page.locator('section.rating-card');
  await ratingCard.getByRole('button', { name: 'Hide' }).click();
  await expect(page.getByRole('heading', { name: 'Growth', exact: true })).toHaveCount(0);
  await ratingCard.getByRole('button', { name: 'Show' }).click();
  await expect(page.getByRole('heading', { name: 'Growth', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Why this verdict' }).click();
  const drawer = page.getByRole('dialog', { name: 'Why this verdict' });
  await expect(drawer.getByLabel(/Overall rating: \d+ out of 100/)).toBeVisible();
  await expect(drawer.getByText('Long-Term Growth Power', { exact: true })).toBeVisible();
  await expect(drawer.getByText('Price Calmness & Drop Risk', { exact: true })).toBeVisible();
});

test('changing the year window reloads history', async ({ page }) => {
  await openPlan(page);

  const reload = page.waitForRequest((req) => req.url().includes('/api/analytics/stocks/RELIANCE/10y') && req.url().includes('years=1'));
  await page.getByRole('group', { name: 'Stock Plan filters' }).getByRole('button', { name: '1 year', exact: true }).click();
  await reload;
  await expect(page.getByRole('group', { name: 'Stock Plan filters' }).getByRole('button', { name: '1 year', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
});

test('changing taste updates the comfort cap without changing the evidence score', async ({ page }) => {
  await openPlan(page);

  const pill = page.getByRole('complementary', { name: /Overall rating:/ }).locator('.overall-rating__score');
  const balancedScore = await pill.textContent();

  await page.getByRole('button', { name: 'Careful & Steady' }).click();
  await expect(page.getByText('Keep any one company under 8% of your portfolio.')).toBeVisible();
  const carefulScore = await pill.textContent();

  await page.getByRole('button', { name: 'Growth-Focused' }).click();
  await expect(page.getByText('Keep any one company under 16% of your portfolio.')).toBeVisible();
  const growthScore = await pill.textContent();

  expect(carefulScore).toBe(balancedScore);
  expect(growthScore).toBe(balancedScore);
});

test('Kite cash of zero keeps the buy plan from suggesting a purchase', async ({ page }) => {
  await mockSignedIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('gyanwire.hideRupees', '0');
  });
  await mockPlanApis(page);
  await page.route('**/api/integrations/kite/status', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/kite/data', (route) => route.fulfill(ok({
    saved: true,
    results: [
      {
        name: 'get_holdings',
        ok: true,
        data: [{ tradingsymbol: 'INFY', quantity: 10, average_price: 1400, last_price: 1600, pnl: 2000 }],
      },
      {
        name: 'get_margins',
        ok: true,
        data: { equity: { available: { cash: 0 }, utilised: { cash: 0 } } },
      },
    ],
  })));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill('RELIANCE');
  const suggestion = page.getByRole('option', { name: /^RELIANCE\b/ });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  await expect(page.getByRole('group', { name: 'Stock Plan filters' })).toBeVisible();
  await expect(page.getByText(/no add amount is suggested/i)).toBeVisible();
});

test('Tickertape Deep Analysis shows the same filters and verdict details', async ({ page }) => {
  await openPlan(page, '/share-market/mcp/deep-analysis?layout=classic');
  await expect(page.getByRole('button', { name: 'Why this verdict' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'These rupee amounts use your money' })).toHaveCount(0);
});

test('Deep Analysis keeps the page width token on desktop and mobile', async ({ page }) => {
  await openPlan(page);
  await expectPageWidthToken(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectPageWidthToken(page);
});
