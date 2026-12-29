import { describe, expect, it } from 'vitest';
import { kiteAccount } from '../kiteView.js';
import { summarizePortfolioHoldings } from '../deepAnalysisHoldings.js';
import { buildDeepAnalysisPlan } from '../deepAnalysisPlan.js';
import {
  actionAdviceBlocked,
  buildStockInput,
  kiteSellableQuantity,
  priceToFiledBook,
} from '../deepAnalysisStockInput.js';

const AS_OF = '2026-12-26';

function series(rows) {
  return rows.map((row) => ({
    trade_date: row.date,
    raw_close: row.raw,
    split_adj_close: row.adj,
    raw_high: row.raw,
    raw_low: row.raw,
  }));
}

describe('Kite sellable quantity', () => {
  it('maps settled quantity to sellableQty and leaves T1 and pledged unsellable', () => {
    expect(kiteSellableQuantity({
      quantity: 10,
      t1_quantity: 4,
      collateral_quantity: 3,
    })).toEqual({
      settledQty: 10,
      t1Qty: 4,
      pledgedQty: 3,
      mtfQty: 0,
      heldQty: 17,
      sellableQty: 10,
    });
  });

  it('counts MTF shares as held and leaves them unsellable', () => {
    expect(kiteSellableQuantity({
      quantity: 10,
      t1_quantity: 2,
      collateral_quantity: 1,
      mtf: { quantity: 4 },
    })).toEqual({
      settledQty: 10,
      t1Qty: 2,
      pledgedQty: 1,
      mtfQty: 4,
      heldQty: 17,
      sellableQty: 10,
    });
  });

  it('treats a T1-only holding as held and not sellable', () => {
    const account = kiteAccount([{
      name: 'get_holdings',
      ok: true,
      data: [{
        tradingsymbol: 'TESTCO',
        quantity: 0,
        t1_quantity: 25,
        collateral_quantity: 0,
        average_price: 100,
        last_price: 110,
      }],
    }]);
    const summary = summarizePortfolioHoldings(account.holdings);
    expect(account.holdings[0].quantity).toBe(25);
    expect(summary.bySymbol.TESTCO.settledQty).toBe(0);
    expect(summary.bySymbol.TESTCO.t1Qty).toBe(25);
    expect(summary.bySymbol.TESTCO.sellableQty).toBe(0);
  });

  it('keeps MTF quantity on the summarized holding used by the plan', () => {
    const account = kiteAccount([{
      name: 'get_holdings',
      ok: true,
      data: [{
        tradingsymbol: 'TESTCO',
        quantity: 10,
        t1_quantity: 2,
        collateral_quantity: 1,
        mtf: { quantity: 4 },
        average_price: 100,
        last_price: 110,
      }],
    }]);
    const summary = summarizePortfolioHoldings(account.holdings);
    expect(summary.bySymbol.TESTCO.quantity).toBe(17);
    expect(summary.bySymbol.TESTCO.mtfQty).toBe(4);
    expect(summary.bySymbol.TESTCO.sellableQty).toBe(10);
    const input = buildStockInput({
      symbol: 'TESTCO',
      holding: summary.bySymbol.TESTCO,
      stock: { symbol: 'TESTCO', end_date: '2026-12-24', last_raw_close: 110 },
      portfolioValue: 500000,
      asOf: AS_OF,
    });
    expect(input.heldQty).toBe(17);
    expect(input.sellableQty).toBe(10);
  });
});

describe('StockInput', () => {
  it('builds the named input fields from holding, prices, and targets', () => {
    const input = buildStockInput({
      symbol: 'TESTCO',
      holding: {
        symbol: 'TESTCO',
        quantity: 12,
        settledQty: 10,
        t1Qty: 2,
        pledgedQty: 0,
        sellableQty: 10,
        averagePrice: 90,
        price: 100,
      },
      stock: {
        symbol: 'TESTCO',
        end_date: '2026-12-24',
        last_raw_close: 99,
        recentSeries: series([{ date: '2026-12-24', raw: 99, adj: 99 }]),
        fundamentals: {
          revenue_yoy_pct: 8,
          as_of_date: '2026-09-30',
          source: 'YAHOO_LIVE_FUNDAMENTALS',
        },
      },
      portfolioValue: 500000,
      userCap: 0.12,
      ratingCap: 0.10,
      brief: { target: '120', median: '118', low: '90', high: '140', notes: [{ date: '2026-10-18' }] },
      asOf: AS_OF,
    });

    expect(input).toMatchObject({
      symbol: 'TESTCO',
      businessType: null,
      sellableQty: 10,
      avgPrice: 90,
      price: 100,
      priceAsOf: '2026-12-24',
      lotSize: null,
      portfolioValue: 500000,
      ratingCap: 0.10,
      userCap: 0.12,
    });
    expect(input.priceHistory).toHaveLength(1);
    expect(input.targets.mean).toBe(120);
    expect(input.metrics.revenue_yoy_pct).toMatchObject({
      value: 8,
      period: '2026-09-30',
      asOf: '2026-09-30',
      source: 'YAHOO_LIVE_FUNDAMENTALS',
      status: 'ok',
    });
  });

  it('marks company data stale when the period end is over 200 days old', () => {
    const input = buildStockInput({
      symbol: 'TESTCO',
      stock: {
        fundamentals: {
          revenue_yoy_pct: 8,
          as_of_date: '2026-05-01',
          source: 'YAHOO_LIVE_FUNDAMENTALS',
        },
      },
      asOf: AS_OF,
    });
    expect(input.metrics.revenue_yoy_pct.status).toBe('stale');
    expect(input.metrics.revenue_yoy_pct.value).toBe(8);
  });

  it('marks analyst targets stale when they are over 90 days old', () => {
    const input = buildStockInput({
      symbol: 'TESTCO',
      brief: { target: '120', notes: [{ date: '2026-09-01' }] },
      asOf: AS_OF,
    });
    expect(input.targets.status).toBe('stale');
    expect(input.targets.asOf).toBe('2026-09-01');
  });

  it('dates analyst targets from the target notes, not from later headlines', () => {
    const input = buildStockInput({
      symbol: 'TESTCO',
      brief: {
        target: '120',
        notes: [{ date: '2026-06-01' }],
        stories: [{ publishedAt: '2026-12-20' }],
      },
      asOf: AS_OF,
    });
    expect(input.targets.asOf).toBe('2026-06-01');
    expect(input.targets.status).toBe('stale');
  });

  it('marks a company metric not_applicable when the business type never uses it', () => {
    const input = buildStockInput({
      symbol: 'TESTBANK',
      businessType: 'bank',
      stock: {
        fundamentals: {
          revenue_yoy_pct: 8,
          nim: 3.4,
          as_of_date: '2026-09-30',
          source: 'YAHOO_LIVE_FUNDAMENTALS',
        },
      },
      asOf: AS_OF,
    });
    expect(input.metrics.nim.status).toBe('ok');
    expect(input.metrics.revenue_yoy_pct.status).toBe('not_applicable');
    expect(input.metrics.order_book?.status ?? input.metrics.debt_to_equity.status).toBe('not_applicable');
  });

  it('keeps a missing metric null with status missing', () => {
    const input = buildStockInput({
      symbol: 'TESTCO',
      stock: { fundamentals: { as_of_date: '2026-09-30', source: 'YAHOO_LIVE_FUNDAMENTALS' } },
      asOf: AS_OF,
    });
    expect(input.metrics.revenue_yoy_pct).toMatchObject({
      value: null,
      status: 'missing',
    });
    expect(input.metrics.revenue_yoy_pct.value).not.toBe(0);
  });

  it('blocks action advice when price or holding quantity is missing', () => {
    const missingPrice = buildStockInput({
      symbol: 'TESTCO',
      holding: { symbol: 'TESTCO', quantity: 10, settledQty: 10, sellableQty: 10 },
      stock: { symbol: 'TESTCO' },
      asOf: AS_OF,
    });
    const missingQty = buildStockInput({
      symbol: 'TESTCO',
      holding: { symbol: 'TESTCO', quantity: null, price: 100 },
      stock: { symbol: 'TESTCO', last_raw_close: 100, end_date: '2026-12-24' },
      asOf: AS_OF,
    });
    expect(missingPrice.price).toBeNull();
    expect(actionAdviceBlocked(missingPrice)).toBe(true);
    expect(actionAdviceBlocked(missingQty)).toBe(true);
  });

  it('uses adjusted prices after a split or bonus, including average price', () => {
    const input = buildStockInput({
      symbol: 'TESTCO',
      holding: {
        symbol: 'TESTCO',
        quantity: 20,
        settledQty: 20,
        sellableQty: 20,
        averagePrice: 200,
        price: 100,
      },
      stock: {
        end_date: '2026-12-24',
        last_raw_close: 100,
        recentSeries: series([
          { date: '2026-12-24', raw: 100, adj: 100 },
          { date: '2026-12-20', raw: 200, adj: 100 },
        ]),
      },
      asOf: AS_OF,
    });
    expect(input.price).toBe(100);
    expect(input.avgPrice).toBe(100);
    expect(input.priceHistory.map((row) => row.close)).toEqual([100, 100]);
    const first = input.priceHistory[1].close;
    const last = input.priceHistory[0].close;
    expect((last - first) / first).toBe(0);
  });

  it('does not rewrite an average that already sits inside the adjusted price range', () => {
    const input = buildStockInput({
      symbol: 'TESTCO',
      holding: {
        symbol: 'TESTCO',
        quantity: 20,
        settledQty: 20,
        sellableQty: 20,
        averagePrice: 200,
        price: 100,
      },
      stock: {
        end_date: '2026-12-24',
        recentSeries: series([
          { date: '2026-12-24', raw: 100, adj: 100 },
          { date: '2026-11-01', raw: 200, adj: 200 },
          { date: '2026-06-01', raw: 400, adj: 200 },
        ]),
      },
      asOf: AS_OF,
    });
    expect(input.avgPrice).toBe(200);
  });

  it('does not rewrite a post-split average that does not match an old raw close', () => {
    const input = buildStockInput({
      symbol: 'TESTCO',
      holding: {
        symbol: 'TESTCO',
        quantity: 20,
        settledQty: 20,
        sellableQty: 20,
        averagePrice: 90,
        price: 50,
      },
      stock: {
        end_date: '2026-12-24',
        recentSeries: series([
          { date: '2026-12-24', raw: 50, adj: 50 },
          { date: '2026-06-01', raw: 100, adj: 50 },
        ]),
      },
      asOf: AS_OF,
    });
    expect(input.avgPrice).toBe(90);
  });

  it('does not treat a dividend-adjusted close as a split', () => {
    const input = buildStockInput({
      symbol: 'TESTCO',
      holding: {
        symbol: 'TESTCO',
        quantity: 20,
        settledQty: 20,
        sellableQty: 20,
        averagePrice: 140,
        price: 130,
      },
      stock: {
        end_date: '2026-12-24',
        recentSeries: series([
          { date: '2026-12-24', raw: 130, adj: 100 },
          { date: '2026-06-01', raw: 128, adj: 99 },
        ]),
      },
      asOf: AS_OF,
    });
    expect(input.avgPrice).toBe(140);
  });
});

describe('buildDeepAnalysisPlan input guard', () => {
  it('returns no buy or sell advice when the holding quantity is missing', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'TESTCO',
        found: true,
        source: 'YAHOO_LIVE',
        yearsRequested: 10,
        trading_days: 252,
        start_date: '2026-01-02',
        end_date: '2026-12-24',
        last_raw_close: 100,
        cagrPct: 10,
        recentSeries: series([{ date: '2026-12-24', raw: 100, adj: 100 }]),
      },
      holding: { symbol: 'TESTCO', quantity: null, price: 100, averagePrice: 90 },
      totalPortfolioInr: 100000,
    });
    expect(plan).toBeTruthy();
    expect(plan.actionAdviceBlocked).toBe(true);
    expect(plan.action.code).toBe('blocked');
    expect(plan.amountRange.minShares).toBeNull();
    expect(plan.amountRange.maxShares).toBeNull();
    expect(plan.nextSteps).toEqual([]);
    expect(JSON.stringify(plan.action)).not.toMatch(/\b(buy|sell|trim|add)\b/i);
  });

  it('returns no buy or sell advice when price is missing', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'TESTCO',
        found: true,
        source: 'YAHOO_LIVE',
        yearsRequested: 10,
        trading_days: 0,
        recentSeries: [],
      },
      holding: { symbol: 'TESTCO', quantity: 10, averagePrice: 90 },
      totalPortfolioInr: 100000,
    });
    expect(plan).toBeTruthy();
    expect(plan.actionAdviceBlocked).toBe(true);
    expect(plan.action.code).toBe('blocked');
    expect(plan.nextSteps).toEqual([]);
    expect(plan.priceZones.currentPrice).toBeNull();
    expect(plan.position.shares).toBe(10);
    expect(plan.verdict.summary).toMatch(/not available/i);
    expect(JSON.stringify(plan.action)).not.toMatch(/\b(buy|sell|trim|add)\b/i);
    expect(JSON.stringify(plan.verdict)).not.toMatch(/\b(buy|sell|trim|add)\b/i);
  });
});

describe('snapshot freshness', () => {
  const session = { asOf: '2026-12-26T06:30:00Z', latestCompletedSession: '2026-12-25' };
  const webQuote = (price, date = '2026-12-25', exchange = 'NSE') => ({
    status: 'ok', price, currency: 'INR', exchange, source: 'Yahoo Finance', session: date,
    tradedAt: `${date}T10:00:00Z`, retrievedAt: '2026-12-26T06:29:00Z',
  });

  it('uses a completed-session price with published book value and rejects a changed share basis', () => {
    const stock = {
      marketSession: session,
      currentQuote: webQuote(859.8),
      end_date: '2026-12-25',
      last_raw_close: 859.8,
      recentSeries: series([{ date: '2026-12-25', raw: 859.8, adj: 859.8 }]),
      fundamentals: { book_value_per_share: 379, as_of_date: '2026-09-30', published_at: '2026-10-17' },
    };
    const priceToBook = () => priceToFiledBook(stock, buildStockInput({ stock, businessType: 'bank' }));
    expect(priceToBook()).toEqual({ pb: 859.8 / 379, pb_price_session: '2026-12-25' });
    stock.recentSeries.push(...series([{ date: '2026-11-01', raw: 1700, adj: 850 }]));
    expect(priceToBook()).toBeNull();
    stock.recentSeries.pop();
    stock.marketSession = { ...session, latestCompletedSession: '2026-12-28' };
    expect(priceToBook()).toBeNull();
  });

  it('05-A uses the web quote ahead of broker and historical prices', () => {
    const result = buildStockInput({
      symbol: 'FIXTURE',
      holding: { quantity: 10, price: 861.2, quoteSession: '2026-12-25' },
      stock: {
        symbol: 'FIXTURE', marketSession: session, currentQuote: webQuote(867.4), end_date: '2026-12-25', last_raw_close: 859.8,
      },
    });
    expect(result.price).toBe(867.4);
    expect(result.snapshot).toMatchObject({
      executionPrice: { value: 867.4, session: '2026-12-25', source: 'web' },
      historicalClose: { value: 859.8, session: '2026-12-25' },
    });
    expect(actionAdviceBlocked(result)).toBe(false);
  });

  it('05-B blocks sizing when the web quote is stale even with a broker and history close', () => {
    const result = buildStockInput({
      holding: { price: 861.2, quoteSession: '2026-12-24', quantity: 10 },
      stock: { marketSession: session, currentQuote: webQuote(862, '2026-12-24'), end_date: '2026-12-25', last_raw_close: 859.8 },
    });
    expect(result.snapshot.executionPrice.status).toBe('stale');
    expect(actionAdviceBlocked(result)).toBe(true);
  });

  it('never uses even a same-day history or broker price when the web fails', () => {
    const stock = { symbol: 'FIXTURE', found: true, exchange: 'BSE', marketSession: session,
      end_date: '2026-12-25', last_raw_close: 859.8, currentQuote: { status: 'missing' } };
    const holding = { price: 861.2, quoteSession: '2026-12-25', quantity: 10 };
    const missing = buildStockInput({ stock, holding });
    expect(missing.price).toBeNull();
    expect(actionAdviceBlocked(missing)).toBe(true);
    const plan = buildDeepAnalysisPlan({ stock, holding });
    expect(plan.position.currentPrice).toBeNull();
    expect(plan.priceZones.currentPrice).toBeNull();
    expect(plan.actionAdviceBlocked).toBe(true);
    stock.currentQuote = webQuote(867.4); // wrong venue
    expect(buildStockInput({ stock, holding }).price).toBeNull();
    stock.currentQuote = webQuote(867.4, '2026-12-25', 'BSE');
    expect(buildStockInput({ stock, holding }).price).toBe(867.4);
  });

  it('05-C stamps the period and publication independently and never treats retrieval as publication', () => {
    const stock = {
      marketSession: session,
      end_date: '2026-12-25',
      fundamentals: {
        roe_pct: 18, as_of_date: '2025-12-31', published_at: '2026-02-14T11:00:00Z',
        fetchedAt: '2026-12-26T06:00:00Z',
      },
    };
    const old = buildStockInput({ stock, asOf: AS_OF });
    expect(old.metrics.roe_pct).toMatchObject({ period: '2025-12-31', asOf: '2026-02-14', status: 'stale' });
    stock.fundamentals.published_at = '2026-12-27T11:00:00Z';
    expect(buildStockInput({ stock, asOf: AS_OF }).metrics.roe_pct.status).toBe('future');
    delete stock.fundamentals.published_at;
    expect(buildStockInput({ stock, asOf: AS_OF }).metrics.roe_pct.status).toBe('missing');
  });

  it('05-D respects explicitly reconciled broker shares and blocks an unresolved adjustment', () => {
    const stock = {
      marketSession: session, currentQuote: webQuote(50), end_date: '2026-12-25', last_raw_close: 50,
      recentSeries: series([
        { date: '2026-12-25', raw: 50, adj: 50 }, { date: '2026-12-24', raw: 100, adj: 50 },
      ]),
    };
    const holding = { quantity: 20, averagePrice: 50, adjustmentStatus: 'reconciled' };
    const reconciled = buildStockInput({ stock, holding });
    expect(reconciled.priceHistory.map(bar => bar.close)).toEqual([50, 50]);
    expect(reconciled.heldQty).toBe(20);
    expect(reconciled.avgPrice).toBe(50);
    expect(actionAdviceBlocked(reconciled)).toBe(false);
    expect(actionAdviceBlocked(buildStockInput({ stock, holding: { ...holding, adjustmentStatus: 'unknown' } })))
      .toBe(true);
  });
});
