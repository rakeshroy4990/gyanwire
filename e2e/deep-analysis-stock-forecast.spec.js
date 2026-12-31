import { test, expect } from './fixtures/deepAnalysisTest.js';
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
  exchange: 'NSE',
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
  marketSession: { asOf: '2026-12-26T06:30:00Z', latestCompletedSession: '2026-12-24' },
  currentQuote: {
    status: 'ok', exchange: 'NSE', currency: 'INR', price: 861.2,
    session: '2026-12-24', tradedAt: '2026-12-24T10:00:00Z',
    retrievedAt: '2026-12-24T10:01:00Z', source: 'TEST_FIXTURE',
  },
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
  currentQuote: {
    status: 'ok', exchange: 'NSE', currency: 'INR', price: 1600,
    session: '2026-12-24', tradedAt: '2026-12-24T10:00:00Z',
    retrievedAt: '2026-12-24T10:01:00Z', source: 'TEST_FIXTURE',
  },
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

test('06-B Deep Analysis shows an analyst comparison under selling pressure without a downside forecast', async ({ page }) => {
  await mockSignedIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('gyanwire.hideRupees', '0');
  });
  await mockForecastPlan(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

  const hdfc = page.getByRole('region', { name: '1-year forecast for HDFCBANK' });
  await expect(hdfc.getByRole('heading', { name: '1-year forecast for HDFCBANK' })).toBeVisible();
  await expect(hdfc.locator('.stock-forecast__rise')).toHaveText(/^[+−-]\d+\.\d%$/);
  await expect(hdfc.getByText(/If selling continues/)).toHaveCount(0);
  await hdfc.getByText('Forecast details', { exact: true }).click();
  await expect(hdfc.getByText('Based on analyst 1-year targets. Informational only. Not investment advice.', { exact: true }))
    .toBeVisible();
  await expect(hdfc.getByRole('button', { name: /Buy|Sell|Add/ })).toHaveCount(0);
  await expect(hdfc.getByText('Published analyst 1-year targets, adjusted slightly with this stock’s growth and ranking checks.')).toHaveCount(0);
  const forecastBox = await hdfc.boundingBox();
  const analystBox = await page.getByRole('region', { name: 'Analyst targets for HDFCBANK' }).boundingBox();
  expect(forecastBox).toBeTruthy();
  expect(analystBox).toBeTruthy();
  expect(forecastBox.y).toBeLessThan(analystBox.y);
  await expectPageWidthToken(page);

  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill('INFY');
  const suggestion = page.getByRole('option', { name: /^INFY\b/ });
  await expect(suggestion).toBeVisible();
  await suggestion.click();

  const infy = page.getByRole('region', { name: '1-year forecast for INFY' });
  await expect(infy.getByRole('heading', { name: '1-year forecast for INFY' })).toBeVisible();
  await expect(infy.locator('.stock-forecast__rise')).toHaveText(/^[+−-]\d+\.\d%$/);
  await expect(infy.getByText(/If selling continues/)).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(infy.locator('.stock-forecast__rise')).toHaveText(/^[+−-]\d+\.\d%$/);
  await expect(infy.getByText(/If selling continues/)).toHaveCount(0);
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
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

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
  await page.goto('/share-market/mcp/deep-analysis?layout=classic');

  const forecast = page.getByRole('region', { name: '1-year forecast for HDFCBANK' });
  await expect(forecast.locator('.stock-forecast__rise')).toHaveText(/^[+−-]\d+\.\d%$/);
  await expect(forecast.getByText(/If selling continues/)).toHaveCount(0);
  await expectPageWidthToken(page);
});

test('02-A switching from a searched company to a holding clears the searched identity', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  await page.route('**/api/analytics/symbols/resolve**', route => route.fulfill(ok({
    unique: true,
    matches: [{ symbol: 'RELIANCE', companyName: 'Reliance Industries Limited' }],
  })));
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  const holdings = page.getByRole('list', { name: 'Top 5 portfolio holdings by invested amount' });
  const holding = holdings.getByRole('button', { name: /^HDFCBANK(?:\s|$)/ });
  await expect(holding).toBeVisible();
  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill('RELIANCE');
  const suggestion = page.getByRole('option', { name: /^RELIANCE\b/ });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  await expect(page.getByText('RELIANCE · Reliance Industries Limited')).toBeVisible();
  await expect(page.getByRole('region', { name: '1-year forecast for RELIANCE' })).toBeVisible();

  await holding.click();
  await expect(page.getByText(/Reliance Industries Limited/)).toHaveCount(0);
  await expect(page.getByRole('region', { name: '1-year forecast for RELIANCE' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: '1-year forecast for HDFCBANK' })).toBeVisible();
});

test('02-C ambiguous suggestions stay unresolved and an unavailable stock can be retried', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  await page.route('**/api/analytics/symbols/resolve**', route => {
    const query = new URL(route.request().url()).searchParams.get('q');
    return route.fulfill(ok(query === 'Tata Motors' ? {
      unique: false,
      matches: [
        { symbol: 'TMCV', companyName: 'Tata Motors Limited' },
        { symbol: 'TMPV', companyName: 'Tata Motors Passenger Vehicles Limited' },
      ],
    } : { matches: [] }));
  });
  let attempts = 0;
  await page.route('**/api/analytics/stocks/UNKNOWN/10y**', route => {
    attempts += 1;
    if (attempts === 1) return route.fulfill(ok({ symbol: 'UNKNOWN', found: false }));
    if (attempts === 2) return route.fulfill({
      status: 503, json: { success: false, message: 'Fixture history unavailable' },
    });
    return route.fulfill(ok({ ...INFY_10Y, symbol: 'UNKNOWN' }));
  });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await expect(page.getByRole('region', { name: '1-year forecast for HDFCBANK' })).toBeVisible();
  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill('Tata Motors');
  await expect(page.getByRole('option', { name: /TMCV/ })).toBeVisible();
  await expect(page.getByRole('option', { name: /TMPV/ })).toBeVisible();

  await search.fill('UNKNOWN');
  await page.getByRole('button', { name: 'Analyze Stock' }).click();
  await expect(page.getByText(/could not find price history for UNKNOWN/)).toBeVisible();
  await expect(page.getByRole('region', { name: '1-year forecast for HDFCBANK' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry stock data' }).click();
  await expect.poll(() => attempts).toBe(2);
  await expect(page.getByRole('alert')).toContainText('Fixture history unavailable');
  await expect(page.getByRole('region', { name: '1-year forecast for HDFCBANK' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry stock data' }).click();
  await expect.poll(() => attempts).toBe(3);
  await expect(page.getByText('Fixture history unavailable')).toHaveCount(0);
});

test('02-B a delayed search resolution cannot replace a later holding selection', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  let completed;
  const resolutionSent = new Promise(resolve => { completed = resolve; });
  await page.route('**/api/analytics/symbols/resolve**', async route => {
    await wait;
    await route.fulfill(ok({
      unique: true,
      matches: [{ symbol: 'RELIANCE', companyName: 'Reliance Industries Limited' }],
    }));
    completed();
  });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await expect(page.getByRole('region', { name: '1-year forecast for HDFCBANK' })).toBeVisible();
  const requested = page.waitForRequest('**/api/analytics/symbols/resolve**');
  await page.getByRole('combobox', { name: /Search Indian stocks/ }).fill('RELIANCE');
  await requested;
  const refreshed = page.waitForResponse('**/api/analytics/stocks/HDFCBANK/10y**');
  await page.getByRole('list', { name: 'Top 5 portfolio holdings by invested amount' })
    .getByRole('button', { name: /^HDFCBANK(?:\s|$)/ }).click();
  release();
  await Promise.all([refreshed, resolutionSent]);
  await expect(page.getByRole('region', { name: '1-year forecast for HDFCBANK' })).toBeVisible();
  await expect(page.getByText(/Reliance Industries Limited/)).toHaveCount(0);
});

test('02-D same-ticker listings with different identities cannot share a stock plan', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  await page.route('**/api/analytics/symbols/resolve**', route => route.fulfill(ok({
    unique: true,
    matches: [
      { symbol: 'SAME', exchange: 'NSE', isin: 'TEST-ONE', companyName: 'Example NSE' },
      { symbol: 'SAME', exchange: 'BSE', isin: 'TEST-TWO', companyName: 'Example BSE' },
    ],
  })));
  let loads = 0;
  await page.route('**/api/analytics/stocks/SAME/10y**', route => {
    loads += 1;
    return route.fulfill(ok({ ...INFY_10Y, symbol: 'SAME' }));
  });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await expect(page.getByRole('region', { name: '1-year forecast for HDFCBANK' })).toBeVisible();
  await page.getByRole('combobox', { name: /Search Indian stocks/ }).fill('SAME');
  const bse = page.getByRole('option', { name: /Example BSE/ });
  await expect(bse).toBeVisible();
  await bse.click();
  await expect(page.getByRole('alert')).toHaveText(/Venue-specific price history is unavailable/);
  expect(loads).toBe(0);
});

test('04-C unavailable verified datasets do not become zero breadth or false matches', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  await page.route('**/api/analytics/reports/daily**', route => route.fulfill(ok({
    status: 'unavailable', message: 'Market breadth needs verified market data.',
  })));
  await page.route('**/api/analytics/screener', route => route.fulfill(ok({
    status: 'unavailable', disclosure: 'Verified company fundamentals are unavailable.', results: [],
  })));
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await page.getByRole('tab', { name: 'Ask AI & Market Mood' }).click();
  await expect(page.getByText('Market breadth needs verified market data.')).toBeVisible();
  await expect(page.getByText('0 up · 0 down')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Find Strong Stocks' }).click();
  await expect(page.getByText('Verified company fundamentals are unavailable.')).toBeVisible();
  await expect(page.getByText(/Found 0 matching companies/)).toHaveCount(0);
});

test('04-D the stock plan displays the verified dataset provider, date and revision', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  await page.route('**/api/analytics/stocks/HDFCBANK/10y**', route => route.fulfill(ok({
    ...HDFC_10Y,
    provenance: {
      origin: 'VERIFIED_MARKET', provider: 'Fixture Exchange',
      effectiveAt: '2026-12-24T10:00:00Z', datasetRevision: 74,
    },
  })));
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await expect(page.getByText('Fixture Exchange · 2026-12-24 · Dataset revision 74')).toBeVisible();
});

test('04-A a market backtest never falls through to the labelled synthetic example', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  let demoRequests = 0;
  await page.route('**/api/analytics/backtest/run', route => route.fulfill({
    status: 503, json: { success: false, message: 'Verified market history is unavailable for this simulation.' },
  }));
  await page.route('**/api/analytics/backtest/sandbox', route => {
    demoRequests += 1;
    return route.fulfill(ok({ origin: 'DEMO', result: { tearSheet: { netCagrPct: 2 } } }));
  });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await page.getByRole('tab', { name: 'Test a Strategy' }).click();
  await page.getByRole('button', { name: 'Run Historical Test' }).click();
  await expect(page.getByRole('alert')).toContainText('Verified market history is unavailable for this simulation.');
  expect(demoRequests).toBe(0);
  await page.getByRole('button', { name: 'Run Synthetic Example' }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic Example Result' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Historical Result/ })).toHaveCount(0);
  expect(demoRequests).toBe(1);
});

test('05-A and 05-B distinguish the broker quote, history close and stale sizing', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  await page.route('**/api/integrations/kite/data', route => route.fulfill(ok({
    saved: true,
    results: [{
      name: 'get_holdings', ok: true,
      data: [{ tradingsymbol: 'HDFCBANK', quantity: 100, average_price: 711.67, last_price: 861.2,
        quoteSession: '2026-12-24' }],
    }],
  })));
  let completedSession = '2026-12-24';
  await page.route('**/api/analytics/stocks/HDFCBANK/10y**', route => route.fulfill(ok({
    ...HDFC_10Y,
    last_raw_close: 859.8,
    recentSeries: series(859.8),
    marketSession: { asOf: '2026-12-26T06:30:00Z', latestCompletedSession: completedSession },
  })));
  const historyResponse = page.waitForResponse(response => response.url().includes('/api/analytics/stocks/HDFCBANK/10y'));
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  const history = await (await historyResponse).json();
  expect(history.data.last_raw_close).toBe(859.8);
  await expect(page.getByText(/Broker snapshot price:\s*₹?861\.20/)).toBeVisible();
  await expect(page.getByText(/Current price:\s*₹861\.20/)).toBeVisible();
  completedSession = '2026-12-25';
  await page.getByRole('button', { name: 'Refresh prices' }).click();
  const pauseReason = page.getByText('The web quote is out of date. Price-based advice is paused.', { exact: true });
  await expect(pauseReason).toBeVisible();
  await expect(pauseReason).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Step-by-step next actions' })).toHaveCount(0);
});

test('06-B stale targets stay historical and create no numeric forecast or purchase steps', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  await page.route('**/api/integrations/tickertape/brief', route => {
    const symbols = route.request().postDataJSON()?.symbols || [];
    return route.fulfill(ok({ holdings: symbols.map(symbol => symbol === 'RELIANCE' ? {
      symbol, median: 1621, target: 1610, low: 1280, high: 1890, analysts: 28, asOf: '2026-03-12',
    } : BRIEFS[symbol]).filter(Boolean) }));
  });
  await page.route('**/api/analytics/symbols/resolve**', route => route.fulfill(ok({
    unique: true, matches: [{ symbol: 'RELIANCE', companyName: 'Reliance Industries Limited' }],
  })));
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill('RELIANCE');
  const suggestion = page.getByRole('option', { name: /^RELIANCE\b/ });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  const forecast = page.getByRole('region', { name: '1-year forecast for RELIANCE' });
  await expect(forecast).toContainText('because the analyst targets are stale');
  await expect(forecast.getByText(/[-+−]\d+\.\d%/)).toHaveCount(0);
  const targets = page.getByRole('region', { name: 'Analyst targets for RELIANCE' });
  await expect(targets).toContainText('Stale');
  await expect(targets.getByText('₹1,621', { exact: true })).toBeVisible();
  const steps = page.getByRole('region', { name: 'Step-by-step next actions' });
  await expect(steps.getByText(/buy a tiny tracker|add the rest|only inside the add range/i)).toHaveCount(0);
});

test('42 holdings use one saved brief batch and avoid per-holding research and quote requests', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  const holdings = [
    { tradingsymbol: 'HDFCBANK', quantity: 100, average_price: 711.67, last_price: 861.2 },
    ...Array.from({ length: 41 }, (_, index) => ({
      tradingsymbol: `FIXTURE${index}`, quantity: 1, average_price: 90, last_price: 100,
    })),
  ];
  await page.route('**/api/integrations/kite/data', route => route.fulfill(ok({
    saved: true, results: [{ name: 'get_holdings', ok: true, data: holdings }],
  })));
  // The selected stock is allowed one exact trailing-dividend lookup.
  // Serve it explicitly so this performance test never depends on a provider.
  await page.route('**/api/stocks/quote?**', route => {
    const providerSymbol = new URL(route.request().url()).searchParams.get('symbol');
    return route.fulfill(ok({ providerSymbol, dividendBasis: 'TRAILING_365_DAY_EVENTS', dividendPerShare: 24 }));
  });
  const requests = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/')) requests.push({
      path: url.pathname, symbol: url.searchParams.get('symbol'), body: request.postDataJSON(),
    });
  });
  const peerResponse = page.waitForResponse('**/api/analytics/stocks/peers?**');
  const selectedDividend = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/stocks/quote' && url.searchParams.get('symbol') === 'HDFCBANK.NS';
  });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');
  await Promise.all([peerResponse, selectedDividend]);
  await expect(page.getByRole('region', { name: '1-year forecast for HDFCBANK' })).toBeVisible();
  const bookReads = requests.filter(request =>
    request.path === '/api/integrations/tickertape/brief' && request.body?.cachedOnly);
  expect(bookReads).toHaveLength(1);
  expect(bookReads[0].body.symbols).toHaveLength(42);
  expect(requests.filter(request => /\/stocks\/FIXTURE\d+\/10y/.test(request.path))).toEqual([]);
  expect(requests.filter(request => request.path === '/api/stocks/quote').map(request => request.symbol))
    .toEqual(['HDFCBANK.NS']);
  expect(requests.filter(request => request.path === '/api/stocks/quote' && request.symbol !== 'HDFCBANK.NS')).toEqual([]);
  expect(requests.filter(request => /\/stocks\/FIXTURE\d+\/current-quote/.test(request.path))).toEqual([]);
});

test('Finance contains the dividend card with cash, yield rating and masked holding income', async ({ page }) => {
  await mockSignedIn(page);
  await mockForecastPlan(page);
  await page.route('**/api/analytics/stocks/INFY/10y**', (route) => route.fulfill(ok({ ...INFY_10Y, sector: 'NSE/BSE' })));
  await page.route('**/api/stocks/quote**', (route) => {
    const providerSymbol = new URL(route.request().url()).searchParams.get('symbol');
    const symbol = providerSymbol?.replace(/\.(NS|BO)$/i, '');
    return route.fulfill(ok(symbol === 'HDFCBANK'
      ? { symbol, providerSymbol, dividendBasis: 'TRAILING_365_DAY_EVENTS', dividendPerShare: 24, dividendYield: 0.15 }
      : { symbol, providerSymbol, dividendBasis: 'TRAILING_365_DAY_EVENTS', dividendPerShare: 8, dividendYield: 0.05 }));
  });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

  const dividend = page.getByRole('article', { name: /^Finance rating:/ })
    .getByRole('article', { name: 'Dividend', exact: true });
  await expect(page.getByRole('heading', { name: 'Dividend for HDFCBANK' })).toHaveCount(0);
  await expect(dividend.getByText('₹24', { exact: true })).toBeVisible();
  await expect(dividend.getByText('2.79%', { exact: true })).toBeVisible();
  await expect(dividend.getByText('65/100 · Moderate', { exact: true })).toBeVisible();
  await expect(dividend.getByText('₹••••', { exact: true })).toBeVisible();
  await expect(dividend.getByText('₹2,400', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show rupee amounts', exact: true }).click();
  await expect(dividend.getByText('₹2,400', { exact: true })).toBeVisible();

  const search = page.getByRole('combobox', { name: /Search Indian stocks/ });
  await search.fill('INFY');
  const suggestion = page.getByRole('option', { name: /^INFY\b/ });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  const unowned = page.getByRole('article', { name: 'Finance', exact: true })
    .getByRole('article', { name: 'Dividend', exact: true });
  await expect(unowned.getByText('₹8', { exact: true })).toBeVisible();
  await expect(unowned.getByText('0.50%', { exact: true })).toBeVisible();
  await expect(unowned.getByText('Annual dividend at your current share count')).toHaveCount(0);
  await expect(dividend).toHaveCount(0);
});

for (const width of [320,1280]) {
  test(`compact section ratings retain outlook and dividend data at ${width}px`, async ({ page }) => {
    await mockSignedIn(page);
    await mockForecastPlan(page);
    await page.setViewportSize({width,height:800});
    await page.route('**/api/stocks/quote**', route => {
      const providerSymbol = new URL(route.request().url()).searchParams.get('symbol');
      return route.fulfill(ok({providerSymbol,dividendBasis:'TRAILING_365_DAY_EVENTS',dividendPerShare:24}));
    });
    await page.goto('/share-market/kite/deep-analysis');
    const outlook=page.locator('button.analysis-row[aria-controls="analysis-outlook"]');
    const dividend=page.locator('button.analysis-row[aria-controls="analysis-dividend"]');
    await expect(outlook).toContainText(/\+\d+\.\d%/);
    await expect(outlook).toContainText(/Provisional · \d+\/100 · Outlook/);
    await expect(dividend).toContainText('₹24.00/share');
    await expect(dividend).toContainText('2.79% yield');
    await expect(dividend).toContainText('65/100 · Moderate');
    await outlook.click();
    await expect(page.locator('#analysis-outlook')).toContainText('Directional projection screen');
    await dividend.click();
    await expect(page.locator('#analysis-dividend')).toContainText('Dividend yield rating');
    await expect(page.locator('#analysis-dividend')).toContainText('65/100 · Moderate');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
