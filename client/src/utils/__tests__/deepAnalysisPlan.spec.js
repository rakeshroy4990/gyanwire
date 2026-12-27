import { describe, expect, it } from 'vitest';
import {
  buildDeepAnalysisPlan,
  computeGrowthProjection,
  formatPricePlain,
  overallRatingFromStock,
  translateMarketRegime,
  translateScoreStance,
  translateTaxBucket,
} from '../deepAnalysisPlan.js';
import {
  findUserHolding,
  matchPortfolioHolding,
  summarizePortfolioHoldings,
} from '../deepAnalysisHoldings.js';

const BANNED_JARGON = [
  /\bCAGR\b/i,
  /\bRSI\b/i,
  /\bSMA\b/i,
  /\bADV20\b/i,
  /\bHysteresis\b/i,
  /\bDuckDB\b/i,
  /\bParquet\b/i,
  /\bWORM\b/i,
  /\bFIFO\b/i,
  /\bDEK\b/,
  /\bDPDP\b/i,
  /\bZ-score\b/i,
  /risk-adjusted score/i,
  /dry powder/i,
  /\blaggard\b/i,
  /\bpromoter\b/i,
  /\blakehouse\b/i,
];

function collectAllStrings(obj, out = []) {
  if (typeof obj === 'string') {
    out.push(obj);
  } else if (Array.isArray(obj)) {
    obj.forEach((v) => collectAllStrings(v, out));
  } else if (obj && typeof obj === 'object') {
    Object.values(obj).forEach((v) => collectAllStrings(v, out));
  }
  return out;
}

function datedBrief(symbol, levels) {
  return {
    symbol,
    analysts: 20,
    notes: [{ date: '2026-11-01' }],
    ...levels,
  };
}

function healthyStock(overrides = {}) {
  return {
    symbol: 'INFY',
    sector: 'IT',
    found: true,
    source: 'DUCKDB_YAHOO_CACHE',
    yearsRequested: 10,
    trading_days: 2520,
    start_date: '2016-12-26',
    end_date: '2026-12-24',
    last_raw_close: 1600,
    drawdownRecovered: true,
    cagrPct: 16.5,
    annualizedVolPct: 21.0,
    maxDrawdownPct: -24.5,
    rsi14: 54,
    sma50: 1540,
    sma200: 1460,
    sma252: 1460,
    sharpeVsRf65: 0.78,
    adv20_inr: 450e7,
    recentSeries: Array.from({ length: 220 }, (_, i) => {
      const close = 1600 - i * 1.1;
      return {
        trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        split_adj_close: close,
        raw_close: close,
        raw_high: close + 8,
        raw_low: close - 8,
      };
    }),
    ...overrides,
  };
}

function weakStock(overrides = {}) {
  return {
    symbol: 'WEAKCO',
    sector: 'Retail',
    found: true,
    source: 'YAHOO_LIVE',
    yearsRequested: 5,
    trading_days: 1260,
    start_date: '2021-12-23',
    end_date: '2026-12-24',
    last_raw_close: 220,
    drawdownRecovered: false,
    cagrPct: -2.4,
    annualizedVolPct: 44.0,
    maxDrawdownPct: -62.0,
    rsi14: 28,
    sma50: 255,
    sma200: 295,
    sma252: 295,
    sharpeVsRf65: -0.25,
    adv20_inr: 4e7,
    recentSeries: [],
    ...overrides,
  };
}

describe('short price history', () => {
  it('does not show a yearly return or a 1-year average when history is under one year', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'TESTNEW',
        found: true,
        source: 'YAHOO_LIVE',
        yearsRequested: 10,
        trading_days: 62,
        start_date: '2026-09-24',
        end_date: '2026-12-24',
        last_raw_close: 2100,
        cagrPct: 306.12,
        annualizedVolPct: 20,
        maxDrawdownPct: -8,
        rsi14: 50,
        sma50: 2080,
        sma200: null,
        recentSeries: Array.from({ length: 62 }, () => ({
          trade_date: '2026-12-24',
          raw_close: 2100,
          split_adj_close: 2100,
        })),
      },
      holding: { symbol: 'TESTNEW', quantity: 2, price: 2100, averagePrice: 2000, value: 4200 },
      totalPortfolioInr: 100000,
    });
    const blob = JSON.stringify(plan);
    expect(blob).not.toMatch(/per year|a year|1-year|1 year|%\/yr|normal year/i);
    expect(plan.healthChecks.find((check) => check.id === 'growth')?.headlineValue).toMatch(/not available/i);
  });
});

describe('buildDeepAnalysisPlan — Strategy decisions, rupee amount ranges, and zero jargon', () => {
  it('recommends Buy in 3 Steps with exact rupee ranges and ordered price zones for an unowned healthy stock', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'balanced',
      regime: { regime: 'BULL_RISK_ON' },
      analystBrief: datedBrief('INFY', { target: '1900', median: '1880', low: '1400', high: '2200' }),
    });

    expect(plan.verdict.code).toBe('good');
    expect(plan.action.code).toBe('buy');
    expect(plan.amountRange.kind).toBe('buy');
    expect(plan.amountRange.minInr).toBeGreaterThanOrEqual(40000);
    expect(plan.amountRange.maxInr).toBeLessThanOrEqual(100000);
    expect(plan.amountRange.maxInr).toBeGreaterThanOrEqual(plan.amountRange.minInr);
    expect(plan.nextSteps).toHaveLength(3);

    const z = plan.priceZones;
    expect(z.historyOnly).toBe(false);
    expect(z.buyRangeLow).toBe(1400);
    expect(z.buyRangeHigh).toBeCloseTo(1900 / 1.10, 5);
    expect(z.holdRangeHigh).toBe(1900);
    expect(z.trimReviewPrice).toBe(1900);
    expect(z.stretchSellPrice).toBe(2200);
    expect(z.reviewLevelLabel).toBe('1-year low');
    expect(z.reviewLevelPrice).toBe(z.low52w);

    // Zero finance jargon anywhere in the user-facing text
    const text = collectAllStrings(plan).join(' ');
    for (const pattern of BANNED_JARGON) {
      expect(text).not.toMatch(pattern);
    }
  });

  it('tells the investor to wait for a dip when a healthy stock is overheated (RSI >= 70)', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ rsi14: 78 }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'balanced',
      analystBrief: datedBrief('INFY', { target: 1800, low: 1450, high: 2000 }),
      asOf: '2026-12-26',
    });

    expect(plan.verdict.code).toBe('good');
    expect(plan.action.code).toBe('buy_wait_dip');
    expect(plan.nextSteps[0].actionLabel).toMatch(/small starter/i);
  });

  it('tells the investor to Trim Some when an owned holding exceeds the safe single-stock cap', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ last_raw_close: 1600 }),
      holding: { symbol: 'INFY', quantity: 150, price: 1600, averagePrice: 1200, value: 240000 },
      totalPortfolioInr: 1000000, // 24% weight vs 12% balanced cap
      cashAvailableInr: 50000,
      riskStyle: 'balanced',
    });

    expect(plan.action.code).toBe('trim');
    expect(plan.amountRange.kind).toBe('sell');
    expect(plan.amountRange.minInr).toBeGreaterThan(0);
    expect(plan.amountRange.maxInr).toBeGreaterThanOrEqual(plan.amountRange.minInr);
    expect(plan.amountRange.maxShares).toBeLessThanOrEqual(150);
    expect(plan.guardrails.concentrationNote).toMatch(/above your 12% comfort limit/i);
  });

  it('recommends Hold & Let It Work when an owned good stock is already right-sized', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ last_raw_close: 1600 }),
      holding: { symbol: 'INFY', quantity: 50, price: 1600, averagePrice: 1400, value: 80000 },
      totalPortfolioInr: 1000000, // 8% weight, right inside 5%–9.5% core band
      cashAvailableInr: 50000,
      riskStyle: 'balanced',
    });

    expect(plan.action.code).toBe('hold');
    expect(plan.amountRange.kind).toBe('hold');
    expect(plan.amountRange.minInr).toBe(0);
    expect(plan.nextSteps.some((step) => /sell|trim|profit booking/i.test(step.actionLabel))).toBe(false);
    expect(plan.staggeredStrategy.profitLadder.tranches).toHaveLength(0);
  });

  it('recommends Avoid (₹0) for an unowned weak stock and Reduce/Exit for an owned weak stock', () => {
    const unowned = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: null,
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
    });
    expect(unowned.verdict.code).toBe('caution');
    expect(unowned.action.code).toBe('avoid');
    expect(unowned.amountRange.minInr).toBe(0);
    expect(unowned.amountRange.maxInr).toBe(0);

    const ownedWait = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, averagePrice: 300, value: 44000 },
      totalPortfolioInr: 500000,
      taxLot: { symbol: 'WEAKCO', holdingDays: 330, taxBucket: 'STCG (<=365d)', daysToLtcg: 36 },
    });
    expect(ownedWait.decision.state).toBe('AT_OR_BELOW_CAP');
    expect(ownedWait.action.code).toBe('hold');

    const owned = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, averagePrice: 300, value: 44000 },
      totalPortfolioInr: 500000,
      taxLot: { symbol: 'WEAKCO', holdingDays: 330, taxBucket: 'STCG (<=365d)', daysToLtcg: 36 },
      allowSellBelowAverage: true,
    });
    expect(owned.decision.state).toBe('AT_OR_BELOW_CAP');
    expect(owned.action.code).toBe('hold');
    expect(owned.amountRange.kind).toBe('hold');
    expect(owned.amountRange.note).toMatch(/sale below the size cap is off/i);
    expect(JSON.stringify(owned)).not.toMatch(/profit booking/i);
  });

  it('waits for the average buy price before selling an owned weak stock that is below cost', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock({
        symbol: 'LICI',
        last_raw_close: 401.5,
        sma50: 401.75,
        sma200: 410.11,
        sma252: 410.11,
        cagrPct: -0.74,
      }),
      holding: { symbol: 'LICI', quantity: 760, price: 401.5, averagePrice: 402, value: 305140 },
      totalPortfolioInr: 2000000,
      cashAvailableInr: 100000,
    });

    expect(plan.verdict.code).toBe('caution');
    expect(plan.decision.state).toBe('OVER_CAP');
    expect(plan.action.code).toBe('trim');
    expect(plan.amountRange.sharePrice).toBe(401.5);
    expect(plan.nextSteps[0].triggerPrice).toBe(401.5);
  });

  it('restores sell-now triggers when the person allows selling below average', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock({
        symbol: 'LICI',
        last_raw_close: 401.5,
        sma50: 401.75,
        sma200: 410.11,
        sma252: 410.11,
        cagrPct: -0.74,
      }),
      holding: { symbol: 'LICI', quantity: 760, price: 401.5, averagePrice: 402, value: 305140 },
      totalPortfolioInr: 2000000,
      cashAvailableInr: 100000,
      allowSellBelowAverage: true,
    });

    expect(plan.decision.state).toBe('OVER_CAP');
    expect(plan.action.code).toBe('trim');
    expect(plan.nextSteps[0].triggerPrice).toBe(401.5);
  });

  it('keeps sell-now steps when the owned weak stock is already at or above average', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, averagePrice: 200, value: 44000 },
      totalPortfolioInr: 500000,
    });

    expect(plan.decision.state).toBe('AT_OR_BELOW_CAP');
    expect(plan.action.code).toBe('hold');
  });

  it('keeps sell-now steps when average buy price is missing', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, value: 44000 },
      totalPortfolioInr: 500000,
    });

    expect(plan.decision.state).toBe('AT_OR_BELOW_CAP');
    expect(plan.action.code).toBe('hold');
  });

  it('reduces immediate buy size during a market crisis', () => {
    const bull = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 200000,
      regime: { regime: 'BULL_RISK_ON' },
      analystBrief: datedBrief('INFY', { target: '1900', median: '1880', low: '1400', high: '2200' }),
    });
    const crisis = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 200000,
      regime: { regime: 'CRISIS' },
      analystBrief: datedBrief('INFY', { target: '1900', median: '1880', low: '1400', high: '2200' }),
    });

    expect(crisis.amountRange.maxInr).toBeLessThan(bull.amountRange.maxInr);
  });

  it('translates market regimes, stances, tax lots, and growth projections into everyday English', () => {
    expect(translateMarketRegime('CRISIS').label).toMatch(/Fear|Fall/i);
    expect(translateScoreStance('ENTER').label).toBe('Ready to buy');
    expect(translateScoreStance('EXIT').label).toMatch(/selling/i);
    expect(translateTaxBucket({ acquiredOn: '2024-01-10', quantity: 1, price: 100 }, '2026-12-24').isLongTerm).toBe(true);
    expect(translateTaxBucket({ holdingDays: 200, daysToLtcg: 166 }).sentence).toBe('Holding period unknown');

    const proj = computeGrowthProjection(1000000, 15, 5);
    expect(proj.endInr).toBeGreaterThan(2000000);
    expect(proj.profitInr).toBeGreaterThan(1000000);
  });

  it('summarizes user portfolio holdings cleanly for position lookup', () => {
    const holdings = [
      { symbol: 'RELIANCE.NS', quantity: 20, price: 2500, averagePrice: 2200 },
      { symbol: 'TCS', quantity: 10, price: 4000, averagePrice: 3500 },
    ];
    const summary = summarizePortfolioHoldings(holdings);
    expect(summary.totalValue).toBe(90000);
    expect(summary.count).toBe(2);

    const rel = findUserHolding(holdings, 'RELIANCE');
    expect(rel.value).toBe(50000);
    expect(rel.weightPct).toBeCloseTo(55.6, 1);
    expect(rel.pnl).toBe(6000);
  });

  it('handles underweight owned good stock with ₹0 cash cleanly without ₹0–₹0 dip copy', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ last_raw_close: 1600 }),
      holding: { symbol: 'INFY', quantity: 10, price: 1600, averagePrice: 1400, value: 16000 },
      totalPortfolioInr: 1000000, // 1.6% weight, underweight vs 5%–9.5%
      cashAvailableInr: 0,
      riskStyle: 'balanced',
    });

    expect(plan.action.code).toBe('hold');
    expect(plan.action.badge).toBe('Hold · Add Later');
    expect(plan.action.subtitle).toMatch(/not enough free money for one share/i);
    expect(plan.action.subtitle).not.toMatch(/cash/i);
    expect(plan.amountRange.note).not.toMatch(/₹0–₹0/);
    expect(plan.amountRange.note).not.toMatch(/above/i);
    expect(plan.amountRange.note).not.toMatch(/cash|budget/i);
  });

  it('does not tell an unowned buyer to enter cash when ready cash is zero', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 0,
      riskStyle: 'balanced',
    });

    expect(plan.amountRange.note).not.toMatch(/enter your available cash/i);
    expect(plan.amountRange.note).toMatch(/no add amount is suggested/i);
    expect(plan.amountRange.note).not.toMatch(/cash|budget/i);
  });

  it('never shows a budget or cash figure in buy notes', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'balanced',
    });

    expect(plan.amountRange.note).not.toMatch(/cash|budget/i);
    expect(plan.action.subtitle).not.toMatch(/budget/i);
  });

  it('masks all personal rupee amounts in sentences when hidePersonalAmounts is true', () => {
    const ownedPlan = buildDeepAnalysisPlan({
      stock: healthyStock({ last_raw_close: 1600 }),
      holding: { symbol: 'INFY', quantity: 50, price: 1600, averagePrice: 1400, value: 80000 },
      totalPortfolioInr: 1000000,
      cashAvailableInr: 75000,
      riskStyle: 'balanced',
      hidePersonalAmounts: true,
    });

    expect(ownedPlan.amountRange.note).toContain('₹••••');
    expect(ownedPlan.amountRange.note).not.toContain('₹80,000');
    expect(ownedPlan.amountRange.note).not.toContain('₹75,000');

    const unownedPlan = buildDeepAnalysisPlan({
      stock: healthyStock({ last_raw_close: 1600 }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 75000,
      riskStyle: 'balanced',
      hidePersonalAmounts: true,
      analystBrief: datedBrief('INFY', { target: '1900', median: '1880', low: '1400', high: '2200' }),
    });

    expect(unownedPlan.action.subtitle).toContain('₹••••');
    expect(unownedPlan.amountRange.note).not.toContain('₹10,00,000');
    expect(unownedPlan.guardrails.concentrationNote).toContain('₹••••');
  });

  it('handles missing last_raw_close and missing moving averages gracefully', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ last_raw_close: 0, sma50: null, sma200: null, sma252: null, recentSeries: [] }),
      holding: null,
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
    });

    const trendCheck = plan.healthChecks.find((c) => c.id === 'trend');
    expect(trendCheck.statusLabel).toMatch(/Not enough recent price history/i);
    expect(trendCheck.plainMeaning).not.toContain('Price (—)');
  });

  it('never rounds trim amounts to ₹0 on a tiny portfolio', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ last_raw_close: 25 }),
      holding: { symbol: 'INFY', quantity: 500, price: 25, averagePrice: 20, value: 12500 },
      totalPortfolioInr: 50000, // 25% weight vs 12% cap
      cashAvailableInr: 0,
      riskStyle: 'balanced',
    });

    expect(plan.action.code).toBe('trim');
    expect(plan.amountRange.minInr).toBeGreaterThan(0);
    expect(plan.amountRange.maxInr).toBeGreaterThanOrEqual(plan.amountRange.minInr);
  });

  it('uses the broker price and rescales zones when history is from before a split', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ symbol: 'HDFCBANK', sector: 'Banks', source: 'DUCKDB_LAKE', last_raw_close: 1995, sma50: 2030, sma200: 2150, sma252: 2150 }),
      holding: { symbol: 'HDFCBANK', quantity: 200, price: 860, averagePrice: 800, value: 172000 },
      totalPortfolioInr: 1_000_000,
      cashAvailableInr: 50000,
      riskStyle: 'balanced',
    });

    expect(plan.priceZones.currentPrice).toBeCloseTo(860, -1);
    expect(plan.priceZones.high52w).toBeLessThan(1200);
    expect(plan.priceZones.historyOnly).toBe(true);
    expect(plan.priceZones.trimReviewPrice).toBeNull();
    expect(plan.isSampleData).toBe(true);
  });

  it('does not treat a lake close near ₹1995 as today’s HDFCBANK price when Kite is disconnected', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'HDFCBANK',
        sector: 'Banks',
        source: 'DUCKDB_LAKE',
        last_raw_close: 1995,
        sma50: 2030,
        sma200: 2150,
        sma252: 2150,
        recentSeries: Array.from({ length: 220 }, (_, i) => ({
          trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
          split_adj_close: 1995 - i * 0.4,
        })),
      }),
      holding: null,
      totalPortfolioInr: 1_000_000,
      cashAvailableInr: 50000,
      riskStyle: 'balanced',
    });

    expect(plan).toBeNull();
  });

  it('overallRatingFromStock matches the Stock Plan overall rating', () => {
    const stock = healthyStock({
      fundamentals: {
        ttm_revenue_cr: 18500,
        revenue_yoy_pct: 24.5,
        roe_pct: 24.0,
        opm_pct: 22.0,
        debt_to_equity: 0.12,
        promoter_holding_pct: 58.0,
        dividend_yield_pct: 1.4,
        inorganic_ma_flag: false,
      },
    });
    const plan = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });
    expect(overallRatingFromStock(stock).eligible).toBe(true);
    expect(overallRatingFromStock(stock).score).toBe(plan.overallRating.score);
  });

  it('overallRatingFromStock includes peer rank when a scoreboard row is present', () => {
    const stock = healthyStock({
      fundamentals: {
        sector: 'IT',
        pe: 22,
        pb: 4.1,
        ttm_revenue_cr: 18500,
        revenue_yoy_pct: 24.5,
        roe_pct: 24.0,
        opm_pct: 22.0,
        debt_to_equity: 0.12,
        promoter_holding_pct: 58.0,
      },
    });
    const scoreRow = { compositeScore: 20, qualityZ: 0.9, growthZ: 0.4 };
    const plan = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      scoreRow,
    });
    expect(overallRatingFromStock(stock, scoreRow).score).toBe(plan.overallRating.score);
    expect(overallRatingFromStock(stock, scoreRow).score).toBe(overallRatingFromStock(stock).score);
    expect(plan.healthChecks.find((check) => check.id === 'peerRank')?.score ?? null).toBeNull();
  });

  it('keeps the Stock Plan rating equal to recommendations when a holding price is close to the history close', () => {
    const stock = healthyStock({
      last_raw_close: 1600,
      sma50: 1540,
      sma200: 1460,
      sma252: 1460,
      fundamentals: {
        sector: 'IT',
        pe: 22,
        pb: 4.1,
        ttm_revenue_cr: 18500,
        revenue_yoy_pct: 24.5,
        roe_pct: 24.0,
        opm_pct: 22.0,
        debt_to_equity: 0.12,
        promoter_holding_pct: 58.0,
      },
    });
    const scoreRow = { compositeScore: 72, qualityZ: 0.4, growthZ: 0.2 };
    const plan = buildDeepAnalysisPlan({
      stock,
      holding: { symbol: 'INFY', quantity: 10, price: 1500, averagePrice: 1400, value: 15000 },
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      scoreRow,
    });
    expect(plan.priceZones.currentPrice).toBe(1500);
    expect(plan.overallRating.score).toBe(overallRatingFromStock(stock, scoreRow).score);
    if (plan.overallRating.score != null) {
      expect(plan.verdict.score).toBe(plan.overallRating.score);
    }
  });

  it('overallRatingFromStock skips unadjusted lake history without a broker price', () => {
    expect(overallRatingFromStock(healthyStock({ source: 'DUCKDB_LAKE' }))).toEqual({ eligible: false, score: null });
  });

  it('includes an overall rating matching the verdict score and tone', () => {
    const healthy = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'balanced',
    });
    expect(healthy.verdict.code).toBe('good');
    if (healthy.overallRating.score == null) {
      expect(healthy.overallRating.label).toBe('Not enough data');
    } else {
      expect(healthy.overallRating.score).toBe(healthy.verdict.score);
      expect(healthy.overallRating.tone).toBe('good');
      expect(['Good', 'Excellent']).toContain(healthy.overallRating.label);
    }
    expect(healthy.overallRating.summary).toBeTruthy();

    const weak = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: null,
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
      riskStyle: 'balanced',
    });
    expect(weak.verdict.code).toBe('caution');
    if (weak.overallRating.score == null) {
      expect(weak.overallRating.label).toBe('Not enough data');
    } else {
      expect(weak.overallRating.score).toBe(weak.verdict.score);
      expect(weak.overallRating.tone).toBe('caution');
      expect(['Weak', 'Very weak']).toContain(weak.overallRating.label);
    }
    expect(weak.overallRating.summary).toBeTruthy();
  });

  it('matches searched stocks outside top 5 against full portfolio by symbol, suffix, or company name', () => {
    const holdings = [
      { symbol: 'RELIANCE', name: 'Reliance Industries Ltd', quantity: 100, price: 2900, averagePrice: 2400 },
      { symbol: 'TCS', name: 'Tata Consultancy Services', quantity: 80, price: 4000, averagePrice: 3500 },
      { symbol: 'INFY', name: 'Infosys Ltd', quantity: 150, price: 1600, averagePrice: 1400 },
      { symbol: 'HDFCBANK', name: 'HDFC Bank Ltd', quantity: 200, price: 860, averagePrice: 800 },
      { symbol: 'ICICIBANK', name: 'ICICI Bank Ltd', quantity: 120, price: 1200, averagePrice: 1000 },
      { symbol: 'TATAMOTORS-EQ', name: 'Tata Motors Ltd', quantity: 50, price: 950, averagePrice: 700 },
    ];
    const summary = summarizePortfolioHoldings(holdings);

    expect(matchPortfolioHolding(summary, 'TATAMOTORS')?.symbol).toBe('TATAMOTORS');
    expect(matchPortfolioHolding(summary, 'TATAMOTORS.NS')?.symbol).toBe('TATAMOTORS');
    expect(matchPortfolioHolding(summary, 'Tata Motors')?.symbol).toBe('TATAMOTORS');
    expect(matchPortfolioHolding(summary, 'Tata Motors')?.quantity).toBe(50);
    expect(matchPortfolioHolding(summary, 'HDFC Bank')?.symbol).toBe('HDFCBANK');
    expect(findUserHolding(holdings, 'Reliance Industries')?.value).toBe(290000);
  });

  it('factors recent growth, profit, order book visibility, and financial health into the verdict score', () => {
    const strongPlan = buildDeepAnalysisPlan({
      stock: healthyStock({
        fundamentals: {
          source: 'YAHOO_LIVE_FUNDAMENTALS',
          as_of_date: '2026-09-30',
          ttm_revenue_cr: 18500,
          revenue_yoy_pct: 24.5,
          cc_growth_pct: 22,
          ebit_margin_pct: 24,
          cfo_to_pat: 1.1,
          attrition_pct: 12,
          deal_wins: 8,
          roe_pct: 24.0,
          opm_pct: 22.0,
          debt_to_equity: 0.12,
          promoter_holding_pct: 58.0,
          dividend_yield_pct: 1.4,
          inorganic_ma_flag: false,
          net_income: 400,
        },
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const weakFinancePlan = buildDeepAnalysisPlan({
      stock: healthyStock({
        fundamentals: {
          source: 'YAHOO_LIVE_FUNDAMENTALS',
          as_of_date: '2026-09-30',
          ttm_revenue_cr: 400,
          revenue_yoy_pct: -4.0,
          cc_growth_pct: -3,
          ebit_margin_pct: 6,
          cfo_to_pat: 0.3,
          attrition_pct: 28,
          deal_wins: 1,
          roe_pct: 5.0,
          opm_pct: 6.0,
          debt_to_equity: 2.1,
          promoter_holding_pct: 22.0,
          dividend_yield_pct: 0.0,
          inorganic_ma_flag: false,
          net_income: 20,
        },
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const ids = strongPlan.healthChecks.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['ccGrowth', 'ebitMargin', 'cashConversion']));
    expect(ids).not.toEqual(expect.arrayContaining(['orderBook', 'financialHealth']));
    expect(strongPlan.healthChecks.find((check) => check.id === 'cashConversion').score)
      .toBeGreaterThan(weakFinancePlan.healthChecks.find((check) => check.id === 'cashConversion').score);
    if (strongPlan.verdict.score != null && weakFinancePlan.verdict.score != null) {
      expect(strongPlan.verdict.score).toBeGreaterThanOrEqual(weakFinancePlan.verdict.score);
    } else {
      expect(strongPlan.verdict.score).toBe(strongPlan.overallRating.score);
      expect(weakFinancePlan.verdict.score).toBe(weakFinancePlan.overallRating.score);
    }

    const text = collectAllStrings(strongPlan).join(' ');
    for (const pattern of BANNED_JARGON) {
      expect(text).not.toMatch(pattern);
    }
  });

  it('excludes unsynced filing checks from the overall rating and explains the basis', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const unsynced = plan.healthChecks.filter((c) => c.hasData === false);
    expect(unsynced.length).toBeGreaterThan(0);
    expect(unsynced.every((c) => c.score === null)).toBe(true);
    expect(unsynced.map((c) => c.statusLabel)).toEqual(
      expect.arrayContaining(['Not available']),
    );
    expect(plan.overallRating.scoredChecksCount).toBe(plan.healthChecks.length - unsynced.length);
    expect(plan.overallRating.totalChecksCount).toBe(plan.healthChecks.length);
    expect(plan.overallRating.basisNote).toContain('excluded');
    expect(plan.overallRating.basisNote).toMatch(/price history only/i);
  });

  it('does not claim price-history-only when company filings exist', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        fundamentals: {
          sector: 'Information Technology',
          pe: 22,
          pb: 4.1,
          revenue_yoy_pct: 12,
          roe_pct: 20,
          opm_pct: 18,
          debt_to_equity: 0.2,
          promoter_holding_pct: 50,
        },
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    expect(plan.overallRating.basisNote).not.toMatch(/price history only/i);
    expect(plan.overallRating.basisNote).toMatch(/checks/);
  });

  it('does not claim price is above the 1-year average when the close is below it', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'NSDL',
        last_raw_close: 745.55,
        sma50: 763.54,
        sma200: 816.07,
        sma252: 816.07,
        rsi14: 29.55,
        cagrPct: -15.07,
        trading_days: 341,
        start_date: '2025-08-06',
        yearsRequested: 10,
        drawdownRecovered: false,
        maxDrawdownPct: -47.52,
        recentSeries: Array.from({ length: 220 }, (_, i) => ({
          trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
          split_adj_close: 745.55 + i * 0.4,
          raw_high: 760.6,
          raw_low: 745,
        })),
      }),
      holding: { symbol: 'NSDL', quantity: 10, price: 745.55, averagePrice: 900, value: 7455.5 },
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
    });

    const upgrade = plan.guardrails.upgradeTriggers.join(' ');
    expect(upgrade).not.toMatch(/comfortably above its 1-year average/i);
    expect(upgrade).not.toMatch(/healthy 40–65 zone \(currently 30\/100\)/);
    expect(plan.healthChecks.find((c) => c.id === 'trend').plainMeaning).toMatch(/below/i);
    expect(plan.priceZones.currentPrice).toBeCloseTo(745.55, 2);
    expect(plan.priceZones.avg200).toBeCloseTo(816.07, 2);
    expect(plan.priceZones.avg50).toBeCloseTo(763.54, 2);
  });

  it('states the actual available history instead of the requested 10-year window', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'NSDL',
        last_raw_close: 745.55,
        sma50: 763.54,
        sma200: 816.07,
        sma252: 816.07,
        cagrPct: -15.07,
        trading_days: 341,
        start_date: '2025-08-06',
        yearsRequested: 10,
      }),
      holding: null,
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
    });

    const growth = plan.healthChecks.find((c) => c.id === 'growth');
    expect(growth.headlineValue).toMatch(/Not available/i);
    expect(growth.plainMeaning).not.toMatch(/last 10 years/i);
    expect(growth.plainMeaning).toMatch(/Not available/i);
    expect(growth.exampleSentence).not.toMatch(/5 years ago/i);
    expect(plan.yearsRequested).toBeLessThan(10);
    expect(plan.historyLabel).toMatch(/1\.4 years|1 year/i);
  });

  it('does not say a worst slump recovered when price is still below the old peak', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        maxDrawdownPct: -47.52,
        drawdownRecovered: false,
      }),
      holding: null,
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
    });

    const safety = plan.healthChecks.find((c) => c.id === 'safety');
    expect(safety.exampleSentence).not.toMatch(/before recovering/i);
    expect(safety.exampleSentence).toMatch(/not fully recovered|still below/i);
  });

  it('keeps live share prices and averages unrounded so ₹745.55 does not become ₹746', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        last_raw_close: 745.55,
        sma50: 763.54,
        sma200: 816.07,
        sma252: 816.07,
      }),
      holding: { symbol: 'INFY', quantity: 10, price: 745.55, averagePrice: 800, value: 7455.5 },
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
    });

    const trend = plan.healthChecks.find((c) => c.id === 'trend');
    expect(trend.plainMeaning).toContain('₹745.55');
    expect(trend.plainMeaning).toContain('₹816.07');
    expect(formatPricePlain(745.55)).toBe('₹745.55');
    expect(formatPricePlain(816.07)).toBe('₹816.07');
  });

  it('lists price above the 1-year average as a strength only when that is currently true', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ last_raw_close: 1600, sma50: 1540, sma200: 1460, sma252: 1460, rsi14: 54 }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const upgrade = plan.guardrails.upgradeTriggers.join(' ');
    expect(upgrade).toMatch(/above its 1-year average/i);
    expect(upgrade).toMatch(/40–65/);
    expect(upgrade).toContain('₹1,460');
  });

  it('does not invent a buying-heat reading when RSI is missing', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ rsi14: null }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const timing = plan.healthChecks.find((c) => c.id === 'timing');
    const upgrade = plan.guardrails.upgradeTriggers.join(' ');
    expect(timing.plainMeaning).not.toMatch(/50 out of 100/);
    expect(upgrade).not.toMatch(/currently 50\/100/);
    expect(timing.hasData).toBe(false);
  });

  it('does not invent growth, swing, or deposit-score numbers when those inputs are missing', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        cagrPct: null,
        annualizedVolPct: null,
        maxDrawdownPct: null,
        sharpeVsRf65: null,
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const growth = plan.healthChecks.find((c) => c.id === 'growth');
    const safety = plan.healthChecks.find((c) => c.id === 'safety');
    const reward = plan.healthChecks.find((c) => c.id === 'reward');
    expect(growth.hasData).toBe(false);
    expect(growth.headlineValue).not.toMatch(/\+0\.0%/);
    expect(safety.hasData).toBe(false);
    expect(safety.headlineValue).not.toMatch(/±25%/);
    expect(reward.hasData).toBe(false);
    expect(reward.headlineValue).not.toMatch(/0\.00/);
  });

  it('does not invent profit, margin, or debt figures when only one filing number is present', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        fundamentals: {
          revenue_yoy_pct: 11.2,
          roe_pct: 19.4,
          promoter_holding_pct: 41,
        },
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const blob = JSON.stringify(plan.healthChecks);
    expect(plan.healthChecks.find((c) => c.id === 'ccGrowth')).toMatchObject({
      value: null,
      headlineValue: 'Not available',
    });
    expect(blob).not.toMatch(/14\.0% margin|0\.50x debt|19\.4%/);
    expect(plan.healthChecks.some((c) => c.id === 'profitability' || c.id === 'orderBook' || c.id === 'financialHealth')).toBe(false);
  });

  it('treats reported zero debt as a strong no-debt balance sheet', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        sector: 'Chemicals',
        fundamentals: {
          sector: 'Chemicals',
          source: 'YAHOO_LIVE_FUNDAMENTALS',
          as_of_date: '2026-09-30',
          debt_to_equity: 0,
          promoter_holding_pct: 90,
          dividend_yield_pct: 2.5,
        },
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });
    const debt = plan.healthChecks.find((c) => c.id === 'debtEquity');
    expect(debt.hasData).toBe(true);
    expect(debt.value).toBe(0);
    expect(debt.headlineValue).toMatch(/0/);
    expect(debt.source).toBe('YAHOO_LIVE_FUNDAMENTALS');
    expect(plan.healthChecks.some((c) => c.id === 'financialHealth')).toBe(false);
  });

  it('uses daily highs and lows for the 1-year range instead of closing prices', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        last_raw_close: 745.55,
        recentSeries: Array.from({ length: 220 }, (_, i) => ({
          trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
          split_adj_close: 745.55,
          raw_close: 745.55,
          raw_high: i === 10 ? 1069.91 : 760.6,
          raw_low: i === 20 ? 699.8 : 745,
        })),
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    expect(plan.priceZones.high52w).toBeCloseTo(1069.91, 2);
    expect(plan.priceZones.low52w).toBeCloseTo(699.8, 2);
    const timing = plan.healthChecks.find((c) => c.id === 'timing');
    expect(timing.exampleSentence).toContain('₹1,069.91');
  });

  it('does not present a close-only series as the true 1-year high and low', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        last_raw_close: 745.55,
        recentSeries: Array.from({ length: 220 }, (_, i) => ({
          trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
          split_adj_close: 745.55 + (i === 10 ? 324.36 : 0),
          raw_close: 745.55 + (i === 10 ? 324.36 : 0),
          raw_high: 745.55 + (i === 10 ? 324.36 : 0),
          raw_low: 745.55 + (i === 10 ? 324.36 : 0),
        })),
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    expect(plan.priceZones.high52w).toBeNull();
    expect(plan.priceZones.low52w).toBeNull();
    const timing = plan.healthChecks.find((c) => c.id === 'timing');
    expect(timing.exampleSentence).not.toMatch(/1-year high/i);
  });

  it('does not invent a peer rank when the scoreboard row has no composite score', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      scoreRow: { symbol: 'INFY', qualityZ: 0.4 },
    });

    const peer = plan.healthChecks.find((c) => c.id === 'peerRank');
    expect(peer?.score ?? null).toBeNull();
    expect(collectAllStrings(plan).join(' ')).not.toMatch(/50 \/ 100 overall rank/);
  });

  it('uses the 252-day mean as the 1-year average even when the 200-day mean disagrees', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'TCS',
        last_raw_close: 2474.90,
        sma50: 2504.30,
        sma200: 2349.85,
        sma252: 2494.63,
        rsi14: 44.17,
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const trend = plan.healthChecks.find((c) => c.id === 'trend');
    expect(plan.priceZones.avg200).toBeCloseTo(2494.63, 2);
    expect(trend.headlineValue).toMatch(/Below 1-year average/i);
    expect(trend.plainMeaning).toMatch(/1-year average \(₹2,494\.63\)/);
    expect(trend.plainMeaning).not.toMatch(/₹2,349\.85/);
    expect(plan.guardrails.upgradeTriggers.join(' ')).not.toMatch(/above its 1-year average/i);
  });

  it('keeps the 1-year high inside the last 52 weeks instead of a 252-session window', () => {
    const recentSeries = [
      { trade_date: '2026-12-24', raw_close: 745.55, split_adj_close: 745.55, raw_high: 760.60, raw_low: 745.00 },
      { trade_date: '2026-10-26', raw_close: 699.80, split_adj_close: 699.80, raw_high: 705.00, raw_low: 688.00 },
      { trade_date: '2026-01-02', raw_close: 1075.25, split_adj_close: 1075.25, raw_high: 1081.00, raw_low: 1060.55 },
      { trade_date: '2025-12-26', raw_close: 1072.75, split_adj_close: 1072.75, raw_high: 1078.00, raw_low: 1065.00 },
      { trade_date: '2025-12-23', raw_close: 1081.40, split_adj_close: 1081.40, raw_high: 1084.90, raw_low: 1065.45 },
    ];

    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'NSDL',
        last_raw_close: 745.55,
        recentSeries,
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    expect(plan.priceZones.high52w).toBeCloseTo(1081.00, 2);
    expect(plan.priceZones.low52w).toBeCloseTo(688.00, 2);
    const timing = plan.healthChecks.find((c) => c.id === 'timing');
    expect(timing.exampleSentence).toContain('₹1,081');
    expect(timing.exampleSentence).not.toContain('₹1,084.90');
  });

  it('does not say price cooled near the 2.5-month average when it is still above that average', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'HDFCBANK',
        last_raw_close: 859.80,
        sma50: 800.62,
        sma200: 772.93,
        sma252: 807.93,
        rsi14: 56.36,
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const trend = plan.healthChecks.find((c) => c.id === 'trend');
    expect(trend.plainMeaning).toMatch(/₹859\.80/);
    expect(trend.plainMeaning).toMatch(/₹800\.62/);
    expect(trend.plainMeaning).toMatch(/₹807\.93/);
    expect(trend.plainMeaning).not.toMatch(/cooled near its 2\.5-month average/i);
    expect(trend.plainMeaning).toMatch(/above/i);
  });

  it('starts HDFCBANK profit-booking at the analyst sell line, not the 1-year high', () => {
    const hdfc = healthyStock({
      symbol: 'HDFCBANK',
      sector: 'Banks',
      last_raw_close: 861.2,
      sma50: 800.61,
      sma200: 807.93,
      sma252: 807.93,
      cagrPct: 12.6,
      rsi14: 54,
      recentSeries: Array.from({ length: 220 }, (_, i) => ({
        trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        split_adj_close: 861.2,
        raw_close: 861.2,
        raw_high: i === 0 ? 1006.4 : 865,
        raw_low: i === 10 ? 669.2 : 854,
      })),
    });
    const holding = {
      symbol: 'HDFCBANK',
      quantity: 93,
      price: 861.2,
      averagePrice: 711.67,
      value: 80091.6,
    };
    const withoutTargets = buildDeepAnalysisPlan({
      stock: hdfc,
      holding,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 50000,
    });
    expect(withoutTargets.priceZones.historyOnly).toBe(true);
    expect(withoutTargets.priceZones.trimReviewPrice).toBeNull();
    expect(withoutTargets.priceZones.reviewLevelPrice).toBeCloseTo(669.2, 1);
    expect(withoutTargets.priceZones.reviewLevelLabel).toBe('1-year low');

    const plan = buildDeepAnalysisPlan({
      stock: hdfc,
      holding,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 50000,
      analystBrief: datedBrief('HDFCBANK', {
        target: '973',
        median: '955',
        low: '830',
        high: '1270',
      }),
    });

    expect(plan.action.code).toBe('hold');
    expect(plan.priceZones.high52w).toBeCloseTo(1006.4, 1);
    expect(plan.priceZones.trimReviewPrice).toBe(973);
    expect(plan.priceZones.stretchSellPrice).toBe(1270);
    expect(plan.priceZones.reviewLevelPrice).toBeCloseTo(669.2, 1);
    expect(plan.priceZones.reviewLevelPrice).not.toBe(711.67);
    expect(plan.nextSteps.some((step) => /profit booking|sell|trim/i.test(step.actionLabel))).toBe(false);
    expect(plan.staggeredStrategy.profitLadder.tranches).toHaveLength(0);
  });

  it('does not round a 29.97 buying-heat reading up to 30 while calling it heavy selling', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'RELIANCE',
        last_raw_close: 1228.8,
        sma50: 1284.34,
        sma252: 1341.16,
        rsi14: 29.97,
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const timing = plan.healthChecks.find((c) => c.id === 'timing');
    expect(timing.headlineValue).toContain('29.97');
    expect(timing.headlineValue).not.toMatch(/^30 \//);
    expect(timing.plainMeaning).toContain('29.97');
    expect(timing.statusLabel).toMatch(/Heavy selling/i);
  });

  it('scores the same yearly swing more strictly for Careful than for Growth-Focused', () => {
    const stock = healthyStock({
      annualizedVolPct: 30,
      maxDrawdownPct: -35,
    });
    const careful = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'careful',
    });
    const balanced = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'balanced',
    });
    const growth = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'growth',
    });

    const carefulSafety = careful.healthChecks.find((c) => c.id === 'safety').score;
    const balancedSafety = balanced.healthChecks.find((c) => c.id === 'safety').score;
    const growthSafety = growth.healthChecks.find((c) => c.id === 'safety').score;

    expect(carefulSafety).toBeLessThan(balancedSafety);
    expect(balancedSafety).toBeLessThan(growthSafety);
    expect(careful.healthChecks.find((c) => c.id === 'growth').score)
      .toBe(growth.healthChecks.find((c) => c.id === 'growth').score);
  });

  it('keeps a bumpy grower from a Careful Good verdict when safety is below 50', () => {
    const stock = healthyStock({
      annualizedVolPct: 30,
      maxDrawdownPct: -35,
    });
    const careful = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'careful',
    });
    const growth = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'growth',
    });

    expect(careful.healthChecks.find((c) => c.id === 'safety').score).toBeLessThan(50);
    expect(careful.verdict.code).not.toBe('good');
    expect(growth.verdict.code).toBe('good');
  });

  it('sizes unpublished cash from the selected taste share of the stock budget', () => {
    const stock = healthyStock();
    const careful = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: null,
      riskStyle: 'careful',
    });
    const growth = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: null,
      riskStyle: 'growth',
    });

    expect(careful.position.cashAvailableInr).toBe(80000);
    expect(growth.position.cashAvailableInr).toBe(160000);
  });

  it('keeps unpublished cash at the taste share for a small stock budget', () => {
    const stock = healthyStock();
    const cashFor = (riskStyle) => buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 150000,
      cashAvailableInr: null,
      riskStyle,
    }).position.cashAvailableInr;

    expect(cashFor('careful')).toBe(12000);
    expect(cashFor('balanced')).toBe(18000);
    expect(cashFor('growth')).toBe(24000);
  });

  it('keeps Kite cash of 0 at 0 for every taste', () => {
    const stock = healthyStock();
    for (const riskStyle of ['careful', 'balanced', 'growth']) {
      const plan = buildDeepAnalysisPlan({
        stock,
        holding: null,
        totalPortfolioInr: 150000,
        cashAvailableInr: 0,
        riskStyle,
      });
      expect(plan.position.cashAvailableInr).toBe(0);
    }
  });

  it('does not say a connected account has no money when one share cannot be bought', () => {
    const unowned = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 150000,
      cashAvailableInr: 0,
      riskStyle: 'balanced',
      analystBrief: datedBrief('INFY', { target: '1900', median: '1880', low: '1400', high: '2200' }),
    });
    const owned = buildDeepAnalysisPlan({
      stock: healthyStock({ last_raw_close: 1600 }),
      holding: { symbol: 'INFY', quantity: 10, price: 1600, averagePrice: 1400, value: 16000 },
      totalPortfolioInr: 1000000,
      cashAvailableInr: 500,
      riskStyle: 'balanced',
      analystBrief: datedBrief('INFY', { target: '1900', median: '1880', low: '1400', high: '2200' }),
    });

    expect(unowned.amountRange.note).not.toMatch(/connected account/i);
    expect(unowned.amountRange.note).toMatch(/not enough free money for one share/i);
    expect(owned.action.subtitle).not.toMatch(/connected account/i);
    expect(owned.action.subtitle).toMatch(/not enough free money for one share/i);
  });

  it('lets overallRatingFromStock follow the selected taste', () => {
    const stock = healthyStock({
      annualizedVolPct: 30,
      maxDrawdownPct: -35,
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'IT',
        pe: 22,
        pb: 4.1,
        ttm_revenue_cr: 18500,
        revenue_yoy_pct: 24.5,
        cc_growth_pct: 22,
        ebit_margin_pct: 24,
        cfo_to_pat: 1.1,
        attrition_pct: 12,
        deal_wins: 8,
        roe_pct: 24.0,
        opm_pct: 22.0,
        debt_to_equity: 0.12,
        promoter_holding_pct: 58.0,
        net_income: 400,
      },
    });
    const careful = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'careful',
    });
    const growth = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'growth',
    });
    expect(careful.healthChecks.find((check) => check.id === 'safety').score)
      .toBeLessThanOrEqual(growth.healthChecks.find((check) => check.id === 'safety').score);
    if (careful.verdict.score != null && growth.verdict.score != null) {
      expect(careful.verdict.score).toBeLessThanOrEqual(growth.verdict.score);
    } else {
      expect(careful.verdict.score).toBe(careful.overallRating.score);
      expect(growth.verdict.score).toBe(growth.overallRating.score);
    }
  });

  it.each([
    ['HDFCBANK'],
    ['INFY'],
    ['CAMS'],
  ])('trims only the slice above the printed safe size for %s, and waits for that share’s analyst sell line', (symbol) => {
    const cases = [
      {
        symbol: 'HDFCBANK',
        stock: healthyStock({
          symbol: 'HDFCBANK',
          sector: 'Banks',
          last_raw_close: 861.2,
          sma50: 800.61,
          sma200: 807.93,
          sma252: 807.93,
          cagrPct: 12.6,
        }),
        holding: { symbol: 'HDFCBANK', quantity: 900, price: 861.2, averagePrice: 711.67, value: 775080 },
        brief: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270' },
        sellLine: 973,
      },
      {
        symbol: 'INFY',
        stock: healthyStock({ symbol: 'INFY', last_raw_close: 1600 }),
        holding: { symbol: 'INFY', quantity: 90, price: 1600, averagePrice: 1400, value: 144000 },
        brief: { symbol: 'INFY', target: '1800', median: '1750', low: '1400', high: '2100' },
        sellLine: 1800,
        totalPortfolioInr: 1000000,
      },
      {
        symbol: 'CAMS',
        stock: healthyStock({
          symbol: 'CAMS',
          sector: 'Financials',
          last_raw_close: 721,
          sma50: 714.85,
          sma200: 733.41,
          sma252: 733.41,
          cagrPct: 7.4,
          rsi14: 52,
        }),
        holding: { symbol: 'CAMS', quantity: 1100, price: 721, averagePrice: 664.70, value: 793100 },
        brief: { symbol: 'CAMS', target: '879', median: '880', low: '730', high: '1013' },
        sellLine: 880,
      },
    ];

    const row = cases.find((item) => item.symbol === symbol);
    const plan = buildDeepAnalysisPlan({
      stock: row.stock,
      holding: row.holding,
      totalPortfolioInr: row.totalPortfolioInr || 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: row.brief,
    });

    expect(plan.symbol).toBe(row.symbol);
    expect(plan.decision.state).toBe('OVER_CAP');
    expect(plan.action.code).toBe('trim');
    expect(plan.amountRange.maxShares).toBe(plan.decision.trimShares);
    expect(plan.nextSteps[0].maxShares).toBe(plan.decision.trimShares);
    expect(plan.nextSteps[0].triggerPrice).toBe(row.holding.price);
    expect(plan.amountRange.sharePrice).toBe(row.holding.price);
    expect(plan.nextSteps.some((step) => /buy|add/i.test(step.actionLabel))).toBe(false);
  });

  it('keeps a right-sized holding on Hold for any share and does not invent a 20–35% rally sale', () => {
    for (const symbol of ['HDFCBANK', 'INFY', 'SBIN']) {
      const price = symbol === 'HDFCBANK' ? 861.2 : 1600;
      const quantity = symbol === 'HDFCBANK' ? 80 : 50;
      const plan = buildDeepAnalysisPlan({
        stock: healthyStock({
          symbol,
          last_raw_close: price,
          sma50: symbol === 'HDFCBANK' ? 800.61 : 1540,
          sma200: symbol === 'HDFCBANK' ? 807.93 : 1460,
          sma252: symbol === 'HDFCBANK' ? 807.93 : 1460,
          cagrPct: symbol === 'HDFCBANK' ? 12.6 : 16.5,
        }),
        holding: {
          symbol,
          quantity,
          price,
          averagePrice: 800,
          value: Math.round(quantity * price),
        },
        totalPortfolioInr: 1000000,
        cashAvailableInr: 50000,
        riskStyle: 'balanced',
        analystBrief: {
          symbol,
          target: symbol === 'HDFCBANK' ? '973' : '1800',
          median: symbol === 'HDFCBANK' ? '955' : '1750',
          high: symbol === 'HDFCBANK' ? '1270' : '2100',
        },
      });

      expect(plan.verdict.code).toBe('good');
      expect(plan.position.currentValue).toBeLessThanOrEqual(plan.position.targetValueMaxInr);
      expect(plan.decision.state).toBe('AT_OR_BELOW_CAP');
      expect(plan.action.code).toBe('hold');
      expect(plan.amountRange.note).not.toMatch(/trim ₹1,/i);
      const rally = plan.nextSteps.find((step) => /profit|trim|rally/i.test(`${step.actionLabel} ${step.reason}`));
      expect(rally).toBeUndefined();
      expect(plan.staggeredStrategy.profitLadder.tranches).toHaveLength(0);
    }
  });

  it('keeps the published analyst sell line when today’s quote equals that line but rounds up', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'THERMAX',
        sector: 'Capital Goods',
        last_raw_close: 3548,
        sma50: 2885.70,
        sma200: 3598.72,
        sma252: 3598.72,
        cagrPct: 9.2,
        rsi14: 48,
      }),
      holding: { symbol: 'THERMAX', quantity: 230, price: 3548, averagePrice: 2830.11, value: 816040 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: { symbol: 'THERMAX', target: '3548', median: '3426', low: '2650', high: '4965' },
    });

    expect(plan.decision.state).toBe('OVER_CAP');
    expect(plan.action.code).toBe('trim');
    expect(plan.nextSteps[0].triggerPrice).toBe(3548);
    expect(plan.amountRange.sharePrice).toBe(3548);
    expect(plan.nextSteps[0].actionLabel).not.toMatch(/Wait for the analyst sell line/i);
  });

  it('counts trim shares at the step trigger price, not at today’s lower price', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'THERMAX',
        sector: 'Capital Goods',
        last_raw_close: 2677.70,
        sma50: 2885.70,
        sma200: 3598.72,
        sma252: 3598.72,
        cagrPct: 9.2,
        rsi14: 48,
      }),
      holding: { symbol: 'THERMAX', quantity: 300, price: 2677.70, averagePrice: 2830.11, value: 803310 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: { symbol: 'THERMAX', target: '3548', median: '3426', low: '2650', high: '4965' },
    });

    expect(plan.decision.state).toBe('OVER_CAP');
    expect(plan.action.code).toBe('trim');
    expect(plan.nextSteps[0].triggerPrice).toBe(2677.70);
    expect(plan.amountRange.maxShares).toBe(plan.decision.trimShares);
    expect(plan.nextSteps[0].maxShares).toBe(plan.decision.trimShares);

    const step1Min = Math.floor(plan.nextSteps[0].amountMinInr / 2677.70);
    const step1Max = Math.round(plan.nextSteps[0].amountMaxInr / 2677.70);

    expect(plan.nextSteps[0].minShares).toBe(step1Min);
    expect(plan.nextSteps[0].maxShares).toBe(step1Max);
    expect(plan.amountRange.minShares).toBe(Math.floor(plan.amountRange.minInr / 2677.70));
    expect(plan.amountRange.maxShares).toBe(Math.min(300, Math.round(plan.amountRange.maxInr / 2677.70)));
  });

  it('sizes a waiting trim from the stake at the sell line, so the minimum sale brings it back inside the printed safe size', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'HDFCBANK',
        sector: 'Banks',
        last_raw_close: 861.2,
        sma50: 800.61,
        sma200: 807.93,
        sma252: 807.93,
        cagrPct: 12.6,
      }),
      holding: { symbol: 'HDFCBANK', quantity: 900, price: 861.2, averagePrice: 711.67, value: 775080 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270' },
    });

    expect(plan.decision.state).toBe('OVER_CAP');
    expect(plan.action.code).toBe('trim');
    expect(plan.nextSteps[0].triggerPrice).toBe(861.2);
    expect(plan.amountRange.maxShares).toBe(plan.decision.trimShares);
    expect(plan.decision.keepShares + plan.decision.trimShares).toBe(900);
  });

  it('does not collapse the trim amount when a holding is only barely above the printed safe size today', () => {
    const barelyOver = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'HDFCBANK',
        sector: 'Banks',
        last_raw_close: 861.2,
        sma50: 800.61,
        sma200: 807.93,
        sma252: 807.93,
        cagrPct: 12.6,
      }),
      holding: { symbol: 'HDFCBANK', quantity: 880, price: 861.2, averagePrice: 711.67, value: 880 * 861.2 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270' },
    });

    expect(barelyOver.decision.state).toBe('OVER_CAP');
    expect(barelyOver.action.code).toBe('trim');
    expect(barelyOver.decision.trimShares).toBeGreaterThan(0);
    expect(barelyOver.amountRange.maxShares).toBe(barelyOver.decision.trimShares);
  });

  it('does not call a price-history sell line an analyst sell line when no analyst brief is available', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'HDFCBANK',
        sector: 'Banks',
        last_raw_close: 861.2,
        sma50: 800.61,
        sma200: 807.93,
        sma252: 807.93,
        cagrPct: 12.6,
      }),
      holding: { symbol: 'HDFCBANK', quantity: 900, price: 861.2, averagePrice: 711.67, value: 775080 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
    });

    expect(plan.action.code).toBe('trim');
    expect(plan.nextSteps[0].actionLabel).not.toMatch(/analyst sell line/i);
    expect(plan.nextSteps[0].reason).not.toMatch(/analyst sell line/i);
  });

  it('prices a caution wait-for-average sale at the average, not at today’s lower price', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'LICI',
        sector: 'Insurance',
        found: true,
        source: 'YAHOO_LIVE',
        last_raw_close: 300,
        drawdownRecovered: false,
        cagrPct: -2.4,
        annualizedVolPct: 44.0,
        maxDrawdownPct: -62.0,
        rsi14: 28,
        sma50: 401.75,
        sma200: 410.11,
        sma252: 410.11,
        sharpeVsRf65: -0.25,
        recentSeries: [],
      },
      holding: { symbol: 'LICI', quantity: 760, price: 300, averagePrice: 402.58, value: 228000 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      analystBrief: { symbol: 'LICI', target: '522', median: '510', low: '400', high: '690' },
    });

    expect(plan.verdict.code).toBe('caution');
    expect(plan.decision.state).toBe('AT_OR_BELOW_CAP');
    expect(plan.action.code).toBe('hold');
    expect(plan.guardrails.downgradeTriggers.join(' ')).not.toMatch(/trim some profit/i);
  });

  it('builds a staggered profit-booking ladder that always keeps a core stake and a 3-tranche buy ladder', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ symbol: 'INFY', last_raw_close: 1600, sma50: 1540, sma200: 1460, rsi14: 54 }),
      holding: { symbol: 'INFY', quantity: 100, averagePrice: 1400, price: 1600 },
      taxLot: { holdingDays: 330, daysToLtcg: 35, taxBucket: 'STCG' },
      totalPortfolioInr: 1500000,
      cashAvailableInr: 100000,
      analystBrief: datedBrief('INFY', { target: '1900', median: '1880', low: '1400', high: '2200' }),
    });

    const { profitLadder, buyLadder } = plan.staggeredStrategy;
    expect(plan.decision.state).toBe('AT_OR_BELOW_CAP');
    expect(profitLadder.tranches).toHaveLength(0);
    expect(profitLadder.coreShares).toBe(100);
    expect(profitLadder.taxNudge).toBe('');

    expect(buyLadder.tranches).toHaveLength(3);
    expect(buyLadder.tranches.map((t) => t.pct)).toEqual([30, 35, 35]);
    expect(buyLadder.tranches[0].triggerPrice).toBeGreaterThan(buyLadder.tranches[1].triggerPrice);
    expect(buyLadder.tranches[1].triggerPrice).toBeGreaterThan(buyLadder.tranches[2].triggerPrice);
  });

  it('caps caution reduction below 100% so it never recommends a full panic exit', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock({ symbol: 'WEAKCO', last_raw_close: 220 }),
      holding: { symbol: 'WEAKCO', quantity: 100, averagePrice: 200, price: 220 },
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
    });

    expect(plan.verdict.code).toBe('caution');
    expect(plan.amountRange.maxInr).toBeLessThan(22000);
    const ladder = plan.staggeredStrategy.profitLadder;
    const stepShares = plan.nextSteps.slice(0, 2).reduce((sum, s) => sum + s.maxShares, 0);
    expect(ladder.maxBookPct).toBeLessThanOrEqual(75);
    expect(ladder.coreHoldPct).toBeGreaterThanOrEqual(25);
    expect(ladder.coreShares).toBe(100 - Math.min(75, stepShares));
  });

  it.each([
    {
      symbol: 'HDFCBANK',
      stock: healthyStock({
        symbol: 'HDFCBANK',
        sector: 'Banks',
        last_raw_close: 861.2,
        sma50: 800.61,
        sma200: 807.93,
        sma252: 807.93,
        cagrPct: 12.6,
      }),
      holding: { symbol: 'HDFCBANK', quantity: 900, price: 861.2, averagePrice: 711.67, value: 775080 },
      brief: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270' },
      sellLine: 973,
    },
    {
      symbol: 'CAMS',
      stock: healthyStock({
        symbol: 'CAMS',
        sector: 'Financials',
        last_raw_close: 721,
        sma50: 714.85,
        sma200: 733.41,
        sma252: 733.41,
        cagrPct: 7.4,
        rsi14: 52,
      }),
      holding: { symbol: 'CAMS', quantity: 1100, price: 721, averagePrice: 664.70, value: 793100 },
      brief: { symbol: 'CAMS', target: '879', median: '880', low: '730', high: '1013' },
      sellLine: 880,
    },
  ])('does not let the $symbol staggered profit ladder sell before the analyst sell line', ({
    stock,
    holding,
    brief,
    sellLine,
  }) => {
    const plan = buildDeepAnalysisPlan({
      stock,
      holding,
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: brief,
    });

    expect(plan.decision.state).toBe('OVER_CAP');
    expect(plan.action.code).toBe('trim');
    expect(plan.staggeredStrategy.profitLadder.tranches[0].triggerPrice).toBe(holding.price);
    expect(plan.staggeredStrategy.profitLadder.tranches[0].shares).toBe(plan.decision.trimShares);
    expect(plan.staggeredStrategy.profitLadder.coreShares).toBe(plan.decision.keepShares);
  });

  it('does not let a right-sized Hold plan book profit on the staggered ladder', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'HAL',
        last_raw_close: 5678,
        sma50: 5121.96,
        sma200: 4559.23,
        sma252: 4559.23,
        cagrPct: 18,
      }),
      holding: { symbol: 'HAL', quantity: 49, price: 5678, averagePrice: 4363.05, value: 278222 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: { symbol: 'HAL', target: '5836', median: '5897', low: '3650', high: '6800' },
    });

    expect(plan.action.code).toBe('hold');
    expect(plan.nextSteps.some((step) => /profit booking|sell|trim/i.test(step.actionLabel))).toBe(false);
    const sold = plan.staggeredStrategy.profitLadder.tranches.reduce((sum, tranche) => sum + tranche.shares, 0);
    expect(sold).toBe(0);
    expect(plan.staggeredStrategy.profitLadder.summary).toMatch(/no profit booking|keep holding/i);
    expect(plan.staggeredStrategy.profitLadder.tranches).toHaveLength(0);
    expect(plan.staggeredStrategy.profitLadder.maxBookPct).toBe(0);
    expect(plan.staggeredStrategy.profitLadder.coreShares).toBe(49);
  });

  it('keeps a Hold ladder with nothing to book free of profit-booking and tax-wait copy', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'HAL',
        last_raw_close: 5678,
        sma50: 5121.96,
        sma200: 4559.23,
        sma252: 4559.23,
        cagrPct: 18,
      }),
      holding: { symbol: 'HAL', quantity: 49, price: 5678, averagePrice: 4363.05, value: 278222 },
      taxLot: { holdingDays: 330, daysToLtcg: 35, taxBucket: 'STCG' },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: { symbol: 'HAL', target: '5836', median: '5897', low: '3650', high: '6800' },
    });

    const ladder = plan.staggeredStrategy.profitLadder;
    expect(plan.action.code).toBe('hold');
    expect(ladder.tranches).toHaveLength(0);
    expect(ladder.taxNudge).toBe('');
    expect(ladder.coreWhy).not.toMatch(/booking partial profits/i);
    expect(ladder.showCore).toBe(true);
  });

  it.each([
    {
      name: 'in profit',
      stock: weakStock({ symbol: 'WEAKCO', last_raw_close: 220 }),
      holding: { symbol: 'WEAKCO', quantity: 100, averagePrice: 200, price: 220 },
      analystBrief: undefined,
    },
    {
      name: 'waiting for average',
      stock: weakStock({ symbol: 'WEAKCO', last_raw_close: 652 }),
      holding: { symbol: 'WEAKCO', quantity: 100, averagePrice: 711.2, price: 652 },
      analystBrief: { symbol: 'WEAKCO', target: '900' },
    },
  ])('labels a caution ($name) ladder as a reduce plan at only the main plan sell prices', ({ stock, holding, analystBrief }) => {
    const plan = buildDeepAnalysisPlan({
      stock,
      holding,
      taxLot: { holdingDays: 330, daysToLtcg: 35, taxBucket: 'STCG' },
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
      riskStyle: 'balanced',
      analystBrief,
    });

    const ladder = plan.staggeredStrategy.profitLadder;
    expect(plan.decision.state).toBe(
      holding.quantity * holding.price > plan.decision.cap * 500000 ? 'OVER_CAP' : 'AT_OR_BELOW_CAP',
    );
    expect(plan.action.code).toBe(plan.decision.state === 'OVER_CAP' ? 'trim' : 'hold');
    expect(ladder.tranches).toHaveLength(plan.decision.state === 'OVER_CAP' ? 1 : 0);
    expect(ladder.tabLabel).not.toMatch(/profit/i);
    expect(ladder.title).not.toMatch(/profit/i);
  });

  it('hides the core-hold row when a small caution holding has no ladder slice', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock({ symbol: 'WEAKCO', last_raw_close: 220 }),
      holding: { symbol: 'WEAKCO', quantity: 1, averagePrice: 200, price: 220 },
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
    });

    const ladder = plan.staggeredStrategy.profitLadder;
    expect(plan.decision.state).toBe('AT_OR_BELOW_CAP');
    expect(plan.action.code).toBe('hold');
    expect(ladder.tranches).toHaveLength(0);
  });

  const halStock = () => healthyStock({
    symbol: 'HAL',
    last_raw_close: 5678,
    sma50: 5121.96,
    sma200: 4559.23,
    sma252: 4559.23,
    cagrPct: 18,
  });

  function mainSellSteps(plan) {
    if (plan.action.code === 'sell' || plan.action.code === 'trim') {
      return { cap: plan.amountRange.maxShares, steps: plan.nextSteps.slice(0, 2) };
    }
    if (plan.action.code === 'hold') {
      return { cap: plan.nextSteps[2]?.maxShares || 0, steps: plan.nextSteps[2] ? [plan.nextSteps[2]] : [] };
    }
    return { cap: 0, steps: [] };
  }

  it.each([
    {
      name: 'HDFCBANK trim',
      input: {
        stock: healthyStock({ symbol: 'HDFCBANK', sector: 'Banks', last_raw_close: 861.2, sma50: 800.61, sma200: 807.93, sma252: 807.93, cagrPct: 12.6 }),
        holding: { symbol: 'HDFCBANK', quantity: 812, price: 861.2, averagePrice: 711.67, value: 699294 },
        totalPortfolioInr: 6270304,
        cashAvailableInr: 550,
        analystBrief: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270' },
      },
    },
    {
      name: 'INFY trim',
      input: {
        stock: healthyStock({ symbol: 'INFY', last_raw_close: 1600, sma50: 1540, sma200: 1460, rsi14: 54 }),
        holding: { symbol: 'INFY', quantity: 100, averagePrice: 1400, price: 1600 },
        totalPortfolioInr: 1500000,
        cashAvailableInr: 100000,
      },
    },
    {
      name: 'HAL hold with rally trim',
      input: {
        stock: halStock(),
        holding: { symbol: 'HAL', quantity: 100, price: 5678, averagePrice: 4363.05, value: 567800 },
        totalPortfolioInr: 6270304,
        cashAvailableInr: 550,
        analystBrief: { symbol: 'HAL', target: '6800', median: '6897', low: '3650', high: '7800' },
      },
    },
    {
      name: 'INFY underweight add',
      input: {
        stock: healthyStock({ symbol: 'INFY', last_raw_close: 1600, sma50: 1540, sma200: 1460, rsi14: 54 }),
        holding: { symbol: 'INFY', quantity: 10, averagePrice: 1400, price: 1600 },
        totalPortfolioInr: 1500000,
        cashAvailableInr: 100000,
        analystBrief: { symbol: 'INFY', target: '1900', median: '1880' },
      },
    },
    {
      name: 'WEAKCO caution in profit',
      input: {
        stock: weakStock({ symbol: 'WEAKCO', last_raw_close: 220 }),
        holding: { symbol: 'WEAKCO', quantity: 100, averagePrice: 200, price: 220 },
        totalPortfolioInr: 500000,
        cashAvailableInr: 50000,
      },
    },
    {
      name: 'WEAKCO caution waiting for average',
      input: {
        stock: weakStock({ symbol: 'WEAKCO', last_raw_close: 652 }),
        holding: { symbol: 'WEAKCO', quantity: 100, averagePrice: 711.2, price: 652 },
        totalPortfolioInr: 500000,
        cashAvailableInr: 50000,
        analystBrief: { symbol: 'WEAKCO', target: '900' },
      },
    },
    {
      name: 'WEAKCO caution selling below average',
      input: {
        stock: weakStock({ symbol: 'WEAKCO', last_raw_close: 652 }),
        holding: { symbol: 'WEAKCO', quantity: 100, averagePrice: 711.2, price: 652 },
        totalPortfolioInr: 500000,
        cashAvailableInr: 50000,
        allowSellBelowAverage: true,
        analystBrief: { symbol: 'WEAKCO', target: '900' },
      },
    },
  ])('keeps the $name profit ladder inside the main plan sell prices and share counts', ({ input }) => {
    const plan = buildDeepAnalysisPlan({ riskStyle: 'balanced', ...input });
    const ladder = plan.staggeredStrategy.profitLadder;
    const totalShares = Math.round(plan.position.shares);
    const { cap, steps } = mainSellSteps(plan);
    const booked = ladder.tranches.reduce((sum, t) => sum + t.shares, 0);

    expect(booked).toBeLessThanOrEqual(cap);
    expect(ladder.coreShares + booked).toBe(totalShares);
    expect(ladder.maxBookPct).toBe(Math.round((booked / totalShares) * 100));
    expect(ladder.coreHoldPct).toBe(100 - ladder.maxBookPct);

    const firstSellPrice = steps[0]?.triggerPrice;
    if (ladder.tranches.length) {
      expect(ladder.tranches[0].triggerPrice).toBe(firstSellPrice);
    }
    let cumulative = 0;
    for (const tranche of ladder.tranches) {
      expect(tranche.shares).toBeGreaterThan(0);
      expect(tranche.pct).toBe(Math.round((tranche.shares / totalShares) * 100));
      expect(tranche.triggerPrice).toBeGreaterThanOrEqual(firstSellPrice);
      if (plan.action.code !== 'sell' && plan.decision?.state !== 'OVER_CAP') {
        expect(tranche.triggerPrice).toBeGreaterThanOrEqual(plan.priceZones.trimReviewPrice);
      }
      if (plan.decision?.state === 'OVER_CAP') {
        expect(tranche.triggerPrice).toBe(plan.decision.trimPrice);
      }
      cumulative += tranche.shares;
      const reachedSteps = steps.filter((s) => s.triggerPrice <= tranche.triggerPrice);
      const allowed = Math.min(cap, reachedSteps.reduce((sum, s) => sum + s.maxShares, 0));
      expect(cumulative).toBeLessThanOrEqual(allowed);
    }
    if (booked === 0) {
      expect(ladder.tranches).toHaveLength(0);
      expect(ladder.summary).toMatch(/keep holding/i);
    }
  });

  const shardaCaution = () => weakStock({
    symbol: 'SHARDACROP',
    sector: 'Chemicals',
    last_raw_close: 625.2,
    cagrPct: 4,
    annualizedVolPct: 34,
    maxDrawdownPct: -55,
    rsi14: 38,
    sma50: 650,
    sma200: 700,
    sma252: 700,
  });

  it.each([
    { name: 'waiting for average', allowSellBelowAverage: false },
    { name: 'selling below average', allowSellBelowAverage: true },
  ])('does not let the SHARDACROP caution ($name) reduce ladder sell more shares than its two sell steps', ({ allowSellBelowAverage }) => {
    const plan = buildDeepAnalysisPlan({
      stock: shardaCaution(),
      holding: { symbol: 'SHARDACROP', quantity: 423, price: 625.2, averagePrice: 748.18, value: 264459.6 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      allowSellBelowAverage,
    });

    expect(plan.verdict.code).toBe('caution');
    expect(plan.decision.state).toBe('AT_OR_BELOW_CAP');
    expect(plan.action.code).toBe('hold');
    const sellSteps = plan.nextSteps.slice(0, 2);
    const stepShares = sellSteps.reduce((sum, s) => sum + (s.maxShares || 0), 0);
    const ladder = plan.staggeredStrategy.profitLadder;
    const booked = ladder.tranches.reduce((sum, t) => sum + t.shares, 0);
    expect(booked).toBe(0);
    expect(booked).toBeLessThanOrEqual(stepShares);
    let cumulative = 0;
    for (const tranche of ladder.tranches) {
      cumulative += tranche.shares;
      const reached = sellSteps.filter((s) => s.triggerPrice <= tranche.triggerPrice);
      expect(cumulative).toBeLessThanOrEqual(reached.reduce((sum, s) => sum + s.maxShares, 0));
    }
  });

  it('does not call a SHARDACROP trim below the average buy price profit booking', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'SHARDACROP',
        sector: 'Chemicals',
        last_raw_close: 625.2,
        cagrPct: 12,
        annualizedVolPct: 30,
        maxDrawdownPct: -45,
        rsi14: 45,
        sma50: 600,
        sma200: 640,
        sma252: 640,
        recentSeries: [],
      }),
      holding: { symbol: 'SHARDACROP', quantity: 1300, price: 625.2, averagePrice: 748.18, value: 812760 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
    });

    expect(plan.verdict.code).toBe('good');
    expect(plan.action.code).toBe('trim');
    expect(plan.nextSteps[0].triggerPrice).toBeLessThan(748.18);
    expect(plan.action.badge).not.toMatch(/profit/i);
    const ladder = plan.staggeredStrategy.profitLadder;
    expect(ladder.title).not.toMatch(/profit/i);
    expect(ladder.tabLabel).not.toMatch(/profit/i);
    expect(ladder.summary).not.toMatch(/\bbook\b/i);
    expect(ladder.coreWhy).not.toMatch(/profit/i);
    for (const tranche of ladder.tranches.filter((t) => t.triggerPrice < 748.18)) {
      expect(tranche.label).not.toMatch(/^Book|lock-in/i);
      expect(tranche.purpose).not.toMatch(/gains|profit/i);
    }
  });

  it('keeps profit-booking copy on a HDFCBANK trim that sells above the average buy price', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ symbol: 'HDFCBANK', sector: 'Banks', last_raw_close: 861.2, sma50: 800.61, sma200: 807.93, sma252: 807.93, cagrPct: 12.6 }),
      holding: { symbol: 'HDFCBANK', quantity: 900, price: 861.2, averagePrice: 711.67, value: 775080 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270' },
    });

    expect(plan.action.code).toBe('trim');
    expect(plan.action.badge).toMatch(/Reduce Size/);
    expect(plan.staggeredStrategy.profitLadder.title).toBe('Reduce');
  });

  it('tells a waiting HDFCBANK trim to wait for the analyst sell line in the headline', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ symbol: 'HDFCBANK', sector: 'Banks', last_raw_close: 861.2, sma50: 800.61, sma200: 807.93, sma252: 807.93, cagrPct: 12.6 }),
      holding: { symbol: 'HDFCBANK', quantity: 900, price: 861.2, averagePrice: 711.67, value: 775080 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270' },
    });

    expect(plan.action.code).toBe('trim');
    expect(plan.amountRange.sharePrice).toBe(861.2);
    expect(plan.action.subtitle).not.toMatch(/wait/i);
  });

  it('keeps the HDFCBANK trim headline share count inside the two sell steps', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ symbol: 'HDFCBANK', sector: 'Banks', last_raw_close: 861.2, sma50: 800.61, sma200: 807.93, sma252: 807.93, cagrPct: 12.6 }),
      holding: { symbol: 'HDFCBANK', quantity: 900, price: 861.2, averagePrice: 711.67, value: 775080 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270' },
    });

    expect(plan.amountRange.sharePrice).toBe(861.2);
    expect(plan.amountRange.maxShares).toBe(plan.decision.trimShares);
    expect(plan.nextSteps[0].maxShares).toBe(plan.amountRange.maxShares);
  });

  it('does not print a sell trigger below today’s price when the share is already above its analyst line', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ symbol: 'HDFCBANK', sector: 'Banks', last_raw_close: 1350, sma50: 1200, sma200: 1100, sma252: 1100, cagrPct: 12.6 }),
      holding: { symbol: 'HDFCBANK', quantity: 812, price: 1350, averagePrice: 711.67, value: 1096200 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: datedBrief('HDFCBANK', { target: '973', median: '955', low: '830', high: '1270' }),
    });

    expect(plan.action.code).toBe('trim');
    expect(plan.nextSteps[0].triggerPrice).toBe(1350);
    expect(plan.priceZones.stretchSellPrice).toBe(1270);
    expect(plan.priceZones.zoneLabel).toBe('Above all analyst targets');
    for (const tranche of plan.staggeredStrategy.profitLadder.tranches) {
      expect(tranche.triggerPrice).toBeGreaterThanOrEqual(1350);
    }
  });

  it('does not tell a Hold plan that today’s price sits between a buy zone and a lower sell line', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ symbol: 'HAL', last_raw_close: 6000, sma50: 5400, sma200: 5000, sma252: 5000, cagrPct: 18 }),
      holding: { symbol: 'HAL', quantity: 20, price: 6000, averagePrice: 4363.05, value: 120000 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      riskStyle: 'balanced',
      analystBrief: datedBrief('HAL', { target: '5836', median: '5897', low: '3650', high: '6800' }),
    });

    expect(plan.action.code).toBe('hold');
    expect(plan.nextSteps[0].triggerText).not.toMatch(/and ₹5,897/);
    expect(plan.priceZones.stretchSellPrice).toBeGreaterThanOrEqual(6000);
  });
});
