import { describe, expect, it } from 'vitest';
import {
  businessTypeFrom,
  failedChecks,
  runHoldingSweep,
} from './checks.js';

function basePlan(overrides = {}) {
  return {
    symbol: 'TESTCO',
    asOfDate: '2026-12-24',
    yearsRequested: 10,
    historyLabel: '10 years',
    action: {
      code: 'hold',
      badge: 'Hold & Let It Work',
      title: 'No urgent buy or sell needed today',
      subtitle: 'Stay patient.',
    },
    amountRange: {
      kind: 'hold',
      minShares: 0,
      maxShares: 0,
      sharePrice: 100,
    },
    position: {
      owned: true,
      shares: 100,
      currentPrice: 100,
      currentValue: 10000,
      currentWeightPct: 5,
      maxSinglePct: 12,
      hardCapInr: 12000,
      targetValueMaxInr: 10000,
    },
    priceZones: {
      currentPrice: 100,
      buyRangeLow: 90,
      buyRangeHigh: 95,
      trimReviewPrice: 120,
    },
    nextSteps: [],
    staggeredStrategy: {
      profitLadder: {
        coreShares: 100,
        tranches: [],
      },
    },
    healthChecks: [],
    overallRating: { score: 70 },
    verdict: { score: 70 },
    ...overrides,
  };
}

function ids(failures) {
  return failures.map((row) => row.check);
}

describe('sweep checks', () => {
  it('flags sell counts that differ between hero, next steps, and ladder', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({
        action: { code: 'trim', badge: 'Trim Some', title: 'Trim', subtitle: 'Trim a slice.' },
        amountRange: { kind: 'sell', minShares: 10, maxShares: 20, sharePrice: 120 },
        nextSteps: [
          { actionLabel: 'Trim first half', triggerText: 'At or above ₹120', triggerPrice: 120, minShares: 8, maxShares: 10 },
          { actionLabel: 'Trim second half', triggerText: 'At or above ₹130', triggerPrice: 130, minShares: 8, maxShares: 15 },
        ],
        staggeredStrategy: { profitLadder: { coreShares: 70, tranches: [{ shares: 12 }, { shares: 18 }] } },
      }),
      analystView: { status: 'ready', priceLabel: '₹100', figures: [] },
      stock: { found: true, yearsRequested: 10, trading_days: 2520, last_raw_close: 100, end_date: '2026-12-24' },
    });
    expect(ids(failures)).toContain(1);
  });

  it('flags sold plus kept that does not equal shares held', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({
        staggeredStrategy: { profitLadder: { coreShares: 80, tranches: [{ shares: 10 }] } },
      }),
      analystView: { status: 'unavailable', figures: [] },
      stock: { found: true, yearsRequested: 10, trading_days: 2520, last_raw_close: 100, end_date: '2026-12-24' },
    });
    expect(ids(failures)).toContain(2);
  });

  it('flags buy text while the holding is over the size cap', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({
        action: { code: 'add', badge: 'Buy More in Steps', title: 'Add', subtitle: 'Add in steps.' },
        position: {
          owned: true,
          shares: 100,
          currentPrice: 100,
          currentValue: 20000,
          currentWeightPct: 15,
          maxSinglePct: 12,
          hardCapInr: 12000,
          targetValueMaxInr: 10000,
        },
      }),
      analystView: { status: 'ready', rank: 'Buying', priceLabel: '₹100', figures: [] },
      stock: { found: true, yearsRequested: 10, trading_days: 2520, last_raw_close: 100, end_date: '2026-12-24' },
    });
    expect(ids(failures)).toContain(3);
  });

  it('does not treat a dated history close as a second current price', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan(),
      analystView: { status: 'ready', priceLabel: '₹100', figures: [], asOf: '2026-11-01' },
      stock: { found: true, yearsRequested: 10, trading_days: 2520, last_raw_close: 99.4, end_date: '2026-12-24' },
    });
    expect(ids(failures)).not.toContain(4);
  });

  it('does not flag buy text when the holding is inside the decision cap', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 112, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({
        decision: { state: 'AT_OR_BELOW_CAP', cap: 0.12 },
        position: {
          owned: true,
          shares: 112,
          currentPrice: 100,
          currentValue: 11200,
          currentWeightPct: 11.2,
          maxSinglePct: 12,
          hardCapInr: 12000,
          targetValueMaxInr: 10000,
          targetWeightMaxPct: 12,
        },
        action: { code: 'hold', badge: 'Hold', title: 'Hold', subtitle: 'Stay patient.' },
        staggeredStrategy: {
          profitLadder: { coreShares: 112, tranches: [] },
          buyLadder: { summary: 'Buy only in ₹90–₹95 while staying under the 12% safe limit.' },
        },
      }),
      analystView: { status: 'ready', rank: 'Buying', priceLabel: '₹100', figures: [], asOf: '2026-11-01' },
      stock: { found: true, yearsRequested: 10, trading_days: 2520, last_raw_close: 100, end_date: '2026-12-24' },
    });
    expect(ids(failures)).not.toContain(3);
  });

  it('flags a price that differs between sections', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 101 },
      matchBarPrice: 101,
      plan: basePlan(),
      analystView: { status: 'ready', priceLabel: '₹100', figures: [] },
      stock: { found: true, yearsRequested: 10, trading_days: 2520, last_raw_close: 100, end_date: '2026-12-24' },
    });
    expect(ids(failures)).toContain(4);
  });

  it('allows an empty add range and still flags a reversed buy range', () => {
    const empty = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({ priceZones: { currentPrice: 100, buyRangeLow: null, buyRangeHigh: null } }),
      analystView: { status: 'unavailable', figures: [] },
      stock: { found: true, yearsRequested: 10, trading_days: 2520, last_raw_close: 100, end_date: '2026-12-24' },
    });
    const reversed = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({ priceZones: { currentPrice: 100, buyRangeLow: 99, buyRangeHigh: 90 } }),
      analystView: { status: 'unavailable', figures: [] },
      stock: { found: true, yearsRequested: 10, trading_days: 2520, last_raw_close: 100, end_date: '2026-12-24' },
    });
    expect(ids(empty)).not.toContain(5);
    expect(ids(reversed)).toContain(5);
  });

  it('flags a wait-for-price step when price is already at or above that price', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 130 },
      matchBarPrice: 130,
      plan: basePlan({
        position: { ...basePlan().position, currentPrice: 130 },
        priceZones: { currentPrice: 130, buyRangeLow: 90, buyRangeHigh: 95, trimReviewPrice: 120 },
        action: {
          code: 'trim',
          badge: 'Trim Some',
          title: 'Trim',
          subtitle: 'Today’s price (₹130) is below your average. Wait for a bounce to ₹150 before selling the first slice.',
        },
        nextSteps: [{
          actionLabel: 'Wait for the analyst sell line, then trim the first half',
          triggerText: 'At or above ₹120',
          triggerPrice: 120,
          minShares: 5,
          maxShares: 5,
        }],
      }),
      analystView: { status: 'unavailable', figures: [] },
      stock: { found: true, yearsRequested: 10, trading_days: 2520, last_raw_close: 130, end_date: '2026-12-24' },
    });
    expect(ids(failures)).toContain(6);
  });

  it('flags a bank metric that the business-type table never shows', () => {
    expect(businessTypeFrom({ sector: 'Banks', industry: 'Private Bank' })).toBe('bank');
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({
        healthChecks: [
          { id: 'orderBook', title: 'Order Book & Demand Visibility', score: 90, hasData: true, headlineValue: 'Growing orders' },
          { id: 'profitability', title: 'Profit & Margins', score: 70, hasData: true, headlineValue: '11.0% profit return · 36.6% margin' },
          { id: 'financialHealth', title: 'Financial Health & Debt', score: 54, hasData: true, headlineValue: '0.97x debt vs own money' },
        ],
      }),
      analystView: { status: 'unavailable', figures: [] },
      stock: {
        found: true,
        sector: 'Banks',
        yearsRequested: 10,
        trading_days: 2520,
        last_raw_close: 100,
        end_date: '2026-12-24',
        fundamentals: { sector: 'Banks', industry: 'Private Bank', as_of_date: '2026-09-30', opm_pct: 36.6, debt_to_equity: 0.97 },
      },
    });
    expect(ids(failures)).toContain(7);
  });

  it('flags a printed number that has no period or date', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({
        asOfDate: '',
        healthChecks: [
          { id: 'recentGrowth', title: 'Recent Business Growth', score: 96, hasData: true, headlineValue: '+80.8% yearly sales growth' },
        ],
      }),
      analystView: {
        status: 'ready',
        priceLabel: '₹100',
        figures: [{ label: 'Mean', value: '₹120' }],
      },
      stock: {
        found: true,
        yearsRequested: 10,
        trading_days: 2520,
        last_raw_close: 100,
        fundamentals: { revenue_yoy_pct: 80.8 },
      },
      brief: { target: '120', median: '118', low: '90', high: '140' },
    });
    expect(ids(failures)).toContain(8);
  });

  it('does not flag analyst targets that carry a note date', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan(),
      analystView: {
        status: 'ready',
        priceLabel: '₹100',
        figures: [{ label: 'Mean', value: '₹120' }],
        asOf: '2026-11-01',
      },
      forecastView: { status: 'ready', asOf: '2026-11-01' },
      stock: {
        found: true,
        yearsRequested: 10,
        trading_days: 2520,
        last_raw_close: 100,
        end_date: '2026-12-24',
        fundamentals: { as_of_date: '2026-09-30' },
      },
      brief: { target: '120', notes: [{ date: '2026-11-01' }] },
    });
    expect(ids(failures)).not.toContain(8);
  });

  it('flags a score produced from a missing input', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({
        healthChecks: [
          { id: 'trend', title: 'Price Direction Right Now', score: 50, headlineValue: 'Average price unavailable' },
        ],
      }),
      analystView: { status: 'unavailable', figures: [] },
      stock: { found: true, yearsRequested: 10, trading_days: 2520, last_raw_close: 100, end_date: '2026-12-24', sma50: null, sma200: null, sma252: null },
    });
    expect(ids(failures)).toContain(9);
  });

  it('classifies market infrastructure and funds from industry and name, not a ticker', () => {
    expect(businessTypeFrom({
      sector: 'Technology',
      industry: 'Information Technology Services',
      name: 'Computer Age Management Services Limited',
    })).toBe('market_services');
    expect(businessTypeFrom({ sector: 'Silver', industry: null, name: null })).toBe('fund_or_trust');
  });

  it('flags a return that asks for more years than the stock has', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({
        yearsRequested: 0.2,
        historyLabel: '3 months',
        healthChecks: [
          { id: 'growth', title: 'Long-Term Growth Power', score: 98, hasData: true, headlineValue: '+306.1% per year', plainMeaning: 'Over the last 3 months, this stock grew at an average of 306.1% a year.' },
          { id: 'trend', title: 'Price Direction Right Now', score: 52, headlineValue: 'Below 1-year average' },
        ],
      }),
      analystView: { status: 'unavailable', figures: [] },
      stock: {
        found: true,
        yearsRequested: 10,
        trading_days: 62,
        cagrPct: 306.12,
        last_raw_close: 100,
        end_date: '2026-12-24',
        start_date: '2026-09-24',
      },
    });
    expect(ids(failures)).toContain(10);
  });

  it('flags a return window longer than the history the stock has', () => {
    const failures = failedChecks({
      holding: { symbol: 'TESTCO', quantity: 100, price: 100 },
      matchBarPrice: 100,
      plan: basePlan({ yearsRequested: 5, historyLabel: '5 years' }),
      analystView: { status: 'unavailable', figures: [] },
      stock: {
        found: true,
        yearsRequested: 5,
        trading_days: 2470,
        cagrPct: 12.6,
        sma200: 100,
        sma252: 100,
        last_raw_close: 100,
        end_date: '2026-12-24',
        start_date: '2016-12-26',
      },
    });
    expect(ids(failures)).toContain(10);
  });

  it('runs the existing plan calculators for one synthetic holding', () => {
    const result = runHoldingSweep({
      holding: {
        symbol: 'TESTCO',
        quantity: 50,
        price: 200,
        value: 10000,
        averagePrice: 180,
      },
      portfolioTotal: 100000,
      cashAvailable: 5000,
      stock: {
        symbol: 'TESTCO',
        sector: 'IT',
        found: true,
        source: 'YAHOO_LIVE',
        yearsRequested: 10,
        trading_days: 2520,
        start_date: '2016-12-26',
        end_date: '2026-12-24',
        last_raw_close: 200,
        drawdownRecovered: true,
        cagrPct: 14,
        annualizedVolPct: 22,
        maxDrawdownPct: -30,
        rsi14: 50,
        sma50: 190,
        sma200: 180,
        sma252: 180,
        sharpeVsRf65: 0.5,
        adv20_inr: 50e7,
        recentSeries: Array.from({ length: 220 }, (_, i) => ({
          trade_date: '2026-12-24',
          raw_close: 200,
          split_adj_close: 200,
          raw_high: 204,
          raw_low: 196,
        })),
      },
      brief: { symbol: 'TESTCO', target: '240', median: '230', low: '180', high: '260', analysts: '12' },
    });
    expect(result.plan).toBeTruthy();
    expect(result.analystView.symbol).toBe('TESTCO');
    expect(Array.isArray(result.failures)).toBe(true);
  });
});
