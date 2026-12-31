import { mockSignedIn } from './mockApi.js';

export const baselineAsOf = '2026-12-26T06:30:00Z';

export function baselineHolding() {
  return {
    tradingsymbol: 'HDFCBANK',
    isin: 'SYNTHETIC-001',
    quantity: 100,
    average_price: 711.67,
    last_price: 861.2,
    pnl: 14953,
  };
}

const ok = (route, data) => route.fulfill({ json: { success: true, data } });

const referenceReads = {
  '/api/industries': [],
  '/api/options': {},
  '/api/portfolio/dividends': {},
  '/api/stocks/quote': { price: 861.2 },
  '/api/analytics/aggregations/sectors': { buckets: [] },
  '/api/analytics/reports/daily': {},
  '/api/analytics/signals/scoreboard': { results: [] },
  '/api/analytics/tax-lots': { lots: [] },
  '/api/analytics/stocks/peers': [],
  '/api/integrations/kite/status': { connected: false },
};

export async function isolateDeepAnalysisApi(target) {
  const unexpected = [];
  await target.route('**/api/**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() === 'GET' && Object.hasOwn(referenceReads, pathname)) {
      await ok(route, referenceReads[pathname]);
      return;
    }
    // This snapshot save is triggered by the holdings loader. Discard it locally.
    if (request.method() === 'PUT' && pathname === '/api/portfolio/dividends') {
      await ok(route, {});
      return;
    }
    if (request.method() === 'POST' && pathname === '/api/integrations/tickertape/brief') {
      await ok(route, { holdings: [] });
      return;
    }
    if (request.method() === 'GET' && pathname === '/api/integrations/tickertape/brief/listing') {
      await ok(route, { holdings: [] });
      return;
    }
    unexpected.push(`${request.method()} ${pathname}`);
    await route.abort();
  });

  return unexpected;
}

export async function mockDeepAnalysisBaseline(page, { signedIn = false } = {}) {
  await page.clock.setFixedTime(new Date(baselineAsOf));
  const unexpected = await isolateDeepAnalysisApi(page);
  if (signedIn) {
    await mockSignedIn(page);
    await page.route('**/api/integrations/kite/status', route => ok(route, { connected: true }));
    await page.route('**/api/integrations/kite/data', route => ok(route, {
      saved: true,
      results: [{ name: 'get_holdings', ok: true, data: [baselineHolding()] }],
    }));
    await page.route('**/api/analytics/symbols', route => ok(route, ['HDFCBANK']));
    await page.route('**/api/analytics/config', route => ok(route, {}));
    await page.route('**/api/analytics/stocks/HDFCBANK/10y**', route => ok(route, {
      found: false, symbol: 'HDFCBANK',
    }));
    await page.route('**/api/integrations/tickertape/brief', route => ok(route, { holdings: [] }));
  } else {
    await page.route('**/api/me/usage', route => route.fulfill({ status: 401, json: { success: false } }));
    await page.route('**/api/integrations/kite/status', route => ok(route, { connected: false }));
    for (const endpoint of ['me', 'refresh']) {
      await page.route(`**/api/auth/${endpoint}`, route => route.fulfill({
        status: 401, json: { success: false },
      }));
    }
  }
  return unexpected;
}

// Synthetic issuer, no user or provider data. Change one capability per fixture.
export function analysisFixture(kind = 'complete') {
  const raw = kind === 'partial';
  const stock = {
    symbol: 'HDFCBANK', exchange: 'NSE', listingId: 101, isin: 'SYNTHETIC-001',
    series: 'EQ', companyName: 'Example Bank', sector: 'Banks', found: kind !== 'empty',
    source: 'YAHOO_LIVE', trading_days: 2200, yearsRequested: 10,
    start_date: '2016-12-26', end_date: '2026-12-24', last_raw_close: 861.2,
    cagrPct: 12, annualizedVolPct: 21, maxDrawdownPct: -34, rsi14: 51,
    sma50: 810, sma200: 800, sma252: 790, sharpeVsRf65: 0.4,
    coverage: { basis: raw ? 'RAW_UNVERIFIED_ACTIONS' : 'TOTAL_RETURN', missingArchives: raw ? 2 : 0 },
    status: kind === 'inactive' ? 'SUSPENDED' : 'ACTIVE',
    fundamentals: { source: 'Synthetic filing', as_of_date: '2026-09-30', published_at: '2026-11-01',
      revenue_yoy_pct: 11, earnings_yoy_pct: 7, nii_yoy_pct: 14, deposit_growth_pct: 9 },
  };
  if (kind === 'ambiguous') return { symbol: stock.symbol, found: false, message: 'Select a specific exchange and series from search.' };
  if (kind === 'noQuote') Object.assign(stock, { marketSession: { asOf: baselineAsOf }, currentQuote: { status: 'missing' } });
  if (!stock.found) {
    stock.trading_days = 0;
    delete stock.last_raw_close;
    stock.issuerSymbol = stock.symbol;
  }
  return stock;
}
