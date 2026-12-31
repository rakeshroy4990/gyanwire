import { describe, expect, it } from 'vitest';
import { analystPriceZones } from '../deepAnalysisZones.js';
import { buildDeepAnalysisPlan } from '../deepAnalysisPlan.js';
import { stockForecastView } from '../deepAnalysisStockForecast.js';
import { valuationView } from '../deepAnalysisBusinessType.js';

const AS_OF = '2026-12-26';
const COMPANY_CHECK_IDS = ['recentGrowth', 'profitability', 'orderBook', 'financialHealth', 'valuation', 'earningsQuality', 'balanceSheet', 'ownership'];

function seriesAround(price, count = 220, startDate = '2026-12-24') {
  const end = Date.parse(`${startDate}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(end - i * 86400000).toISOString().slice(0, 10);
    return {
      trade_date: date,
      raw_close: price,
      split_adj_close: price,
      close: price,
    };
  });
}

function datedBrief(symbol, levels) {
  return {
    symbol,
    analysts: 12,
    notes: [{ date: '2026-11-01' }],
    ...levels,
  };
}

function generalStock(overrides = {}) {
  const price = overrides.last_raw_close ?? 100;
  return {
    symbol: 'TESTCO',
    sector: 'Consumer Defensive',
    found: true,
    source: 'YAHOO_LIVE',
    yearsRequested: 5,
    trading_days: 1260,
    start_date: '2021-12-24',
    end_date: '2026-12-24',
    first_tr_close: 80,
    last_tr_close: price,
    last_raw_close: price,
    cagrPct: 8,
    annualizedVolPct: 18,
    maxDrawdownPct: -12,
    rsi14: 52,
    sma50: price,
    sma200: price,
    sma252: price,
    recentSeries: seriesAround(price),
    fundamentals: {
      sector: 'Consumer Defensive',
      industry: 'Packaged Foods',
      source: 'YAHOO_LIVE_FUNDAMENTALS',
      as_of_date: '2026-09-30',
      revenue_yoy_pct: 10,
      roe_pct: 16,
      opm_pct: 14,
      debt_to_equity: 0.2,
      pe: 22,
      pb: 3,
      eps_ttm: 8,
      net_income: 40,
    },
    ...overrides,
  };
}

function planFor({
  stock,
  holding,
  totalPortfolioInr,
  userCap = 0.10,
  ratingCap = 0.10,
  analystBrief = null,
  asOf = AS_OF,
} = {}) {
  return buildDeepAnalysisPlan({
    stock,
    holding,
    totalPortfolioInr,
    userCap,
    ratingCap,
    analystBrief,
    asOf,
  });
}

function blobOf(plan) {
  return JSON.stringify(plan);
}

describe('Task 9 scenario proofs', () => {
  it('trims nothing when the holding is under the size cap', () => {
    const plan = planFor({
      stock: generalStock(),
      holding: { symbol: 'TESTCO', quantity: 20, price: 100, averagePrice: 90, value: 2000 },
      totalPortfolioInr: 100000,
    });
    expect(plan.decision.trimShares).toBe(0);
    expect(plan.decision.keepShares).toBe(20);
    expect(plan.decision.state).toBe('AT_OR_BELOW_CAP');
  });

  it('brings a far-over-cap holding back to the cap, or states the remainder', () => {
    const reachable = planFor({
      stock: generalStock(),
      holding: { symbol: 'TESTCO', quantity: 200, price: 100, averagePrice: 80, value: 20000 },
      totalPortfolioInr: 100000,
    });
    const afterValue = reachable.decision.keepShares * 100;
    expect(afterValue / 100000).toBeLessThanOrEqual(0.10 + 1e-9);
    expect(reachable.decision.trimShares).toBeGreaterThan(0);

    const remainder = planFor({
      stock: generalStock(),
      holding: {
        symbol: 'TESTCO',
        quantity: 200,
        sellableQty: 20,
        price: 100,
        averagePrice: 80,
        value: 20000,
      },
      totalPortfolioInr: 100000,
    });
    expect(remainder.decision.trimShares).toBe(20);
    expect(remainder.decision.keepShares * 100 / 100000).toBeGreaterThan(0.10);
    expect(remainder.decision.remainingNote).toMatch(/stay above the cap/);
    expect(blobOf(remainder)).toMatch(/stay above the cap/);
  });

  it('drops profit-booking text when the position is at a loss', () => {
    const plan = planFor({
      stock: generalStock(),
      holding: { symbol: 'TESTCO', quantity: 40, price: 100, averagePrice: 140, value: 4000 },
      totalPortfolioInr: 100000,
    });
    expect(plan.position.avgBuyPrice).toBeGreaterThan(plan.position.currentPrice);
    expect(blobOf(plan)).not.toMatch(/book profit|profit booking|profit-booking|Book up/i);
  });

  it('offers no add and no wait-for-sell-line when price is above the high target', () => {
    const brief = datedBrief('TESTCO', { target: 110, median: 108, low: 90, high: 120 });
    const plan = planFor({
      stock: generalStock({ last_raw_close: 140, last_tr_close: 140, recentSeries: seriesAround(140), sma50: 130, sma200: 120, sma252: 120 }),
      holding: { symbol: 'TESTCO', quantity: 20, price: 140, averagePrice: 100, value: 2800 },
      totalPortfolioInr: 100000,
      analystBrief: brief,
    });
    expect(plan.priceZones.zoneState).toBe('ABOVE_ALL');
    expect(plan.priceZones.buyRangeLow).toBeNull();
    expect(plan.priceZones.buyRangeHigh).toBeNull();
    const text = [
      plan.action?.title,
      plan.action?.subtitle,
      plan.amountRange?.note,
      plan.staggeredStrategy?.buyLadder?.summary,
      ...(plan.nextSteps || []).flatMap((step) => [step.actionLabel, step.triggerText, step.timing, step.reason]),
    ].join(' ');
    expect(text).not.toMatch(/wait for (the )?(sell|trim)/i);
    expect(plan.nextSteps.some((step) => /\b(buy|add)\b/i.test(step.actionLabel || '') && !/do not add/i.test(step.actionLabel || ''))).toBe(false);
    expect(plan.amountRange?.kind).not.toBe('buy');
    expect(plan.action?.code).not.toBe('buy');
    expect(plan.action?.code).not.toBe('add');
    expect(plan.staggeredStrategy?.buyLadder?.tranches?.length || 0).toBe(0);

    const sized = planFor({
      stock: generalStock({ last_raw_close: 140, last_tr_close: 140, recentSeries: seriesAround(140), sma50: 130, sma200: 120, sma252: 120 }),
      holding: { symbol: 'TESTCO', quantity: 60, price: 140, averagePrice: 100, value: 8400 },
      totalPortfolioInr: 100000,
      analystBrief: brief,
    });
    expect(sized.priceZones.zoneState).toBe('ABOVE_ALL');
    expect(sized.nextSteps.some((step) => /\b(buy|add)\b/i.test(`${step.actionLabel || ''} ${step.reason || ''}`) && !/do not add/i.test(step.actionLabel || ''))).toBe(false);
    expect(String(sized.amountRange?.note || '')).not.toMatch(/\badd\b/i);
  });

  it('draws no add zone when the low target is already above mean/1.10', () => {
    const brief = datedBrief('TESTCO', { target: 1100, median: 1080, low: 1050, high: 1300 });
    expect(brief.low).toBeGreaterThan(brief.target / 1.10);
    const zones = analystPriceZones({ brief, price: 1060, asOf: AS_OF });
    expect(zones.add).toBeNull();
    const plan = planFor({
      stock: generalStock({ last_raw_close: 1060, last_tr_close: 1060, recentSeries: seriesAround(1060), sma50: 1040, sma200: 1000, sma252: 1000 }),
      holding: { symbol: 'TESTCO', quantity: 5, price: 1060, averagePrice: 900, value: 5300 },
      totalPortfolioInr: 200000,
      analystBrief: brief,
    });
    expect(plan.priceZones.buyRangeLow).toBeNull();
    expect(plan.priceZones.buyRangeHigh).toBeNull();
  });

  it('shows no bands and no forecast when there are no analysts', () => {
    const plan = planFor({
      stock: generalStock(),
      holding: { symbol: 'TESTCO', quantity: 10, price: 100, averagePrice: 90, value: 1000 },
      totalPortfolioInr: 100000,
      analystBrief: null,
    });
    const zones = analystPriceZones({ brief: null, price: 100, asOf: AS_OF });
    const forecast = stockForecastView({ symbol: 'TESTCO', brief: null, price: 100, plan, asOf: AS_OF });
    expect(zones.bands).toBeNull();
    expect(plan.priceZones.historyOnly).toBe(true);
    expect(plan.priceZones.buyRangeLow).toBeNull();
    expect(forecast.status).toBe('unavailable');
    expect(forecast.risePct).toBeNull();
    expect(forecast.fallPct).toBeNull();
  });

  it('shows no 1, 3, or 5-year return when the stock has been listed 8 months', () => {
    for (const years of [1, 3, 5]) {
      const plan = buildDeepAnalysisPlan({
        stock: {
          symbol: 'NEWCO',
          found: true,
          source: 'YAHOO_LIVE',
          yearsRequested: years,
          trading_days: 160,
          start_date: '2026-04-24',
          end_date: '2026-12-24',
          first_tr_close: 100,
          last_tr_close: 140,
          last_raw_close: 140,
          cagrPct: 48.2,
          annualizedVolPct: 22,
          maxDrawdownPct: -9,
          rsi14: 55,
          sma50: 130,
          recentSeries: [],
        },
        holding: { symbol: 'NEWCO', quantity: 4, price: 140, averagePrice: 120, value: 560 },
        totalPortfolioInr: 200000,
        userCap: 0.10,
        ratingCap: 0.10,
        asOf: AS_OF,
      });
      const growth = plan.healthChecks.find((check) => check.id === 'growth');
      expect(growth.headlineValue).toBe("+40.0% total return (observed window)");
      expect(growth.score).toBeNull();
      expect(JSON.stringify(plan)).not.toMatch(/48\.2%/);
    }
  });

  it('trims an SME holding in whole lots of 1,000', () => {
    const plan = planFor({
      stock: generalStock({ lotSize: 1000, sector: 'Industrials', fundamentals: {
        sector: 'Industrials',
        industry: 'Specialty Industrial Machinery',
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        revenue_yoy_pct: 8,
        roe_pct: 12,
        opm_pct: 11,
        debt_to_equity: 0.4,
        pe: 18,
        pb: 2,
        eps_ttm: 5,
        net_income: 12,
      } }),
      holding: {
        symbol: 'TESTCO',
        quantity: 12050,
        price: 100,
        averagePrice: 80,
        value: 1205000,
        lotSize: 1000,
      },
      totalPortfolioInr: 10000000,
    });
    expect(plan.decision.trimShares).toBeGreaterThan(0);
    expect(plan.decision.trimShares % 1000).toBe(0);
    expect(plan.decision.keepShares % 1000).toBe(50);
  });

  it('does not treat a 1:1 bonus as a 50% fall', () => {
    const recentSeries = [
      { trade_date: '2026-12-24', raw_close: 100, split_adj_close: 100 },
      { trade_date: '2026-12-23', raw_close: 100, split_adj_close: 100 },
      ...Array.from({ length: 30 }, (_, i) => ({
        trade_date: new Date(Date.parse('2026-12-22T00:00:00Z') - i * 86400000).toISOString().slice(0, 10),
        raw_close: 200,
        split_adj_close: 100,
      })),
    ];
    const plan = planFor({
      stock: generalStock({
        last_raw_close: 100,
        last_tr_close: 100,
        recentSeries,
        sma50: 100,
        sma200: 100,
        sma252: 100,
      }),
      holding: { symbol: 'TESTCO', quantity: 20, price: 100, averagePrice: 200, value: 2000 },
      totalPortfolioInr: 100000,
    });
    expect(plan.stockInput.avgPrice).toBe(100);
    expect(plan.position.avgBuyPrice).toBe(100);
    expect(plan.priceZones.recent1mPct == null || plan.priceZones.recent1mPct > -20).toBe(true);
    expect(blobOf(plan)).not.toMatch(/-50(\.0)?%/);
    const closes = plan.stockInput.priceHistory.map((row) => row.close);
    expect(Math.min(...closes)).toBe(100);
    expect(Math.max(...closes)).toBe(100);
  });

  it('gives a loss-making company no P/E score', () => {
    const stock = generalStock({
      fundamentals: {
        sector: 'Consumer Defensive',
        industry: 'Packaged Foods',
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        revenue_yoy_pct: 4,
        roe_pct: -8,
        opm_pct: -2,
        debt_to_equity: 0.5,
        pe: -6,
        pb: 1.2,
        eps_ttm: -3,
        net_income: -20,
      },
    });
    const view = valuationView({ businessType: 'general', fundamentals: stock.fundamentals });
    const plan = planFor({
      stock,
      holding: { symbol: 'TESTCO', quantity: 10, price: 100, averagePrice: 90, value: 1000 },
      totalPortfolioInr: 100000,
    });
    const valuation = plan.healthChecks.find((check) => check.id === 'valuation');
    expect(view.usesPe).toBe(false);
    expect(valuation?.headlineValue || '').not.toMatch(/P\/E/);
    expect(JSON.stringify(valuation || {})).not.toMatch(/P\/E/);
  });

  it('keeps company ratios off an unknown business type', () => {
    const plan = planFor({
      stock: generalStock({
        sector: 'NSE/BSE',
        fundamentals: {
          sector: 'NSE/BSE',
          source: 'YAHOO_LIVE_FUNDAMENTALS',
          as_of_date: '2026-09-30',
          revenue_yoy_pct: 20,
          pe: 15,
          roe_pct: 18,
          opm_pct: 20,
          debt_to_equity: 0.3,
        },
      }),
      holding: { symbol: 'TESTCO', quantity: 10, price: 100, averagePrice: 90, value: 1000 },
      totalPortfolioInr: 100000,
    });
    expect(plan.stockInput.businessType).toBe('unknown');
    expect(plan.healthChecks.some((check) => COMPANY_CHECK_IDS.includes(check.id))).toBe(false);
    expect(blobOf(plan.healthChecks)).not.toMatch(/P\/E|ROE|operating margin|debt vs own money/i);
  });

  it('trims HDFCBANK 812 shares at ₹861.20 on a ₹62.5 lakh book with a 10% cap to 87 sold and 725 kept', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'HDFCBANK',
        sector: 'Financial Services',
        found: true,
        source: 'YAHOO_LIVE',
        yearsRequested: 10,
        trading_days: 2520,
        start_date: '2016-12-26',
        end_date: '2026-12-24',
        last_raw_close: 861.2,
        first_tr_close: 400,
        last_tr_close: 861.2,
        cagrPct: 12.6,
        annualizedVolPct: 20,
        maxDrawdownPct: -28,
        rsi14: 52,
        sma50: 800.61,
        sma200: 807.93,
        sma252: 807.93,
        recentSeries: seriesAround(861.2),
        fundamentals: {
          sector: 'Financial Services',
          industry: 'Banks - Regional',
          source: 'YAHOO_LIVE_FUNDAMENTALS',
          as_of_date: '2026-09-30',
          pb: 2.4,
          roe_pct: 14,
          pe: 18,
        },
      },
      holding: { symbol: 'HDFCBANK', quantity: 812, price: 861.2, averagePrice: 711.67, value: 699294.4 },
      totalPortfolioInr: 6250000,
      userCap: 0.10,
      ratingCap: 0.10,
      asOf: AS_OF,
    });
    expect(plan.decision.trimShares).toBe(87);
    expect(plan.decision.keepShares).toBe(725);
    expect(plan.amountRange.maxShares).toBe(87);
  });
});
