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
  /\bSharpe\b/i,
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

function healthyStock(overrides = {}) {
  return {
    symbol: 'INFY',
    sector: 'IT',
    found: true,
    source: 'DUCKDB_YAHOO_CACHE',
    yearsRequested: 10,
    trading_days: 2520,
    start_date: '2016-12-26',
    end_date: '2026-12-23',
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
    end_date: '2026-12-23',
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

describe('buildDeepAnalysisPlan — Strategy decisions, rupee amount ranges, and zero jargon', () => {
  it('recommends Buy in 3 Steps with exact rupee ranges and ordered price zones for an unowned healthy stock', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
      riskStyle: 'balanced',
      regime: { regime: 'BULL_RISK_ON' },
    });

    expect(plan.verdict.code).toBe('good');
    expect(plan.action.code).toBe('buy');
    expect(plan.amountRange.kind).toBe('buy');
    expect(plan.amountRange.minInr).toBeGreaterThanOrEqual(40000);
    expect(plan.amountRange.maxInr).toBeLessThanOrEqual(100000);
    expect(plan.amountRange.maxInr).toBeGreaterThanOrEqual(plan.amountRange.minInr);
    expect(plan.nextSteps).toHaveLength(3);

    // Price zones must be strictly ordered
    const z = plan.priceZones;
    expect(z.safetyFloorPrice).toBeLessThan(z.strongBuyLow);
    expect(z.strongBuyLow).toBeLessThanOrEqual(z.strongBuyHigh);
    expect(z.strongBuyHigh).toBeLessThan(z.normalBuyLow);
    expect(z.normalBuyLow).toBeLessThanOrEqual(z.normalBuyHigh);
    expect(z.normalBuyHigh).toBeLessThan(z.trimReviewPrice);
    expect(z.trimReviewPrice).toBeLessThan(z.stretchSellPrice);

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
    expect(plan.nextSteps).toHaveLength(3);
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
    expect(ownedWait.action.code).toBe('sell');
    expect(ownedWait.nextSteps[0].triggerText).toBe('At or above ₹300');

    const owned = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, averagePrice: 300, value: 44000 },
      totalPortfolioInr: 500000,
      taxLot: { symbol: 'WEAKCO', holdingDays: 330, taxBucket: 'STCG (<=365d)', daysToLtcg: 36 },
      allowSellBelowAverage: true,
    });
    expect(owned.action.code).toBe('sell');
    expect(owned.amountRange.kind).toBe('sell');
    expect(owned.amountRange.minInr).toBeGreaterThan(0);
    expect(owned.amountRange.note).toMatch(/36 days left/i);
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
    expect(plan.waitForAverageAvailable).toBe(true);
    expect(plan.action.code).toBe('sell');
    expect(plan.action.badge).toBe('Wait for your average');
    expect(plan.action.title).toMatch(/Wait to sell LICI until the price is back at your average/);
    expect(plan.action.subtitle).toMatch(/₹402/);
    expect(plan.nextSteps[0].actionLabel).toBe('Wait, then sell first slice');
    expect(plan.nextSteps[0].triggerPrice).toBe(402);
    expect(plan.nextSteps[0].triggerText).toBe('At or above ₹402');
    expect(plan.nextSteps[0].triggerText).not.toMatch(/401\.50/);
    expect(plan.nextSteps[1].triggerPrice).toBeGreaterThanOrEqual(402);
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

    expect(plan.waitForAverageAvailable).toBe(true);
    expect(plan.nextSteps[0].actionLabel).toBe('Sell first slice');
    expect(plan.nextSteps[0].triggerText).toMatch(/Near ₹401\.50 or higher/);
  });

  it('keeps sell-now steps when the owned weak stock is already at or above average', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, averagePrice: 200, value: 44000 },
      totalPortfolioInr: 500000,
    });

    expect(plan.waitForAverageAvailable).toBe(false);
    expect(plan.nextSteps[0].actionLabel).toBe('Sell first slice');
    expect(plan.nextSteps[0].triggerText).toMatch(/Near ₹220 or higher/);
  });

  it('keeps sell-now steps when average buy price is missing', () => {
    const plan = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: { symbol: 'WEAKCO', quantity: 200, price: 220, value: 44000 },
      totalPortfolioInr: 500000,
    });

    expect(plan.waitForAverageAvailable).toBe(false);
    expect(plan.nextSteps[0].triggerText).toMatch(/Near ₹220 or higher/);
  });

  it('reduces immediate buy size during a market crisis', () => {
    const bull = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 200000,
      regime: { regime: 'BULL_RISK_ON' },
    });
    const crisis = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 200000,
      regime: { regime: 'CRISIS' },
    });

    expect(crisis.amountRange.maxInr).toBeLessThan(bull.amountRange.maxInr);
  });

  it('translates market regimes, stances, tax lots, and growth projections into everyday English', () => {
    expect(translateMarketRegime('CRISIS').label).toMatch(/Fear|Fall/i);
    expect(translateScoreStance('ENTER').label).toBe('Ready to buy');
    expect(translateScoreStance('EXIT').label).toMatch(/selling/i);
    expect(translateTaxBucket({ holdingDays: 400, daysToLtcg: 0 }).isLongTerm).toBe(true);
    expect(translateTaxBucket({ holdingDays: 200, daysToLtcg: 166 }).daysToLowerTax).toBe(166);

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
    expect(plan.action.badge).toMatch(/Cash Ready/i);
    expect(plan.action.subtitle).toMatch(/ready cash/i);
    expect(plan.amountRange.note).not.toMatch(/₹0–₹0/);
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
    });

    expect(unownedPlan.action.subtitle).toContain('₹••••');
    expect(unownedPlan.amountRange.note).toContain('₹••••');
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
    expect(plan.priceZones.trimReviewPrice).toBeLessThan(1200);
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
    expect(overallRatingFromStock(stock, scoreRow).score).not.toBe(overallRatingFromStock(stock).score);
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
    expect(plan.verdict.score).toBe(plan.overallRating.score);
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
    expect(healthy.overallRating.score).toBe(healthy.verdict.score);
    expect(healthy.overallRating.tone).toBe('good');
    expect(['Good', 'Excellent']).toContain(healthy.overallRating.label);
    expect(healthy.overallRating.summary).toBeTruthy();

    const weak = buildDeepAnalysisPlan({
      stock: weakStock(),
      holding: null,
      totalPortfolioInr: 500000,
      cashAvailableInr: 50000,
      riskStyle: 'balanced',
    });
    expect(weak.verdict.code).toBe('caution');
    expect(weak.overallRating.score).toBe(weak.verdict.score);
    expect(weak.overallRating.tone).toBe('caution');
    expect(['Weak', 'Very weak']).toContain(weak.overallRating.label);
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
          ttm_revenue_cr: 18500,
          revenue_yoy_pct: 24.5,
          roe_pct: 24.0,
          opm_pct: 22.0,
          debt_to_equity: 0.12,
          promoter_holding_pct: 58.0,
          dividend_yield_pct: 1.4,
          inorganic_ma_flag: false,
        },
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const weakFinancePlan = buildDeepAnalysisPlan({
      stock: healthyStock({
        fundamentals: {
          ttm_revenue_cr: 400,
          revenue_yoy_pct: -4.0,
          roe_pct: 5.0,
          opm_pct: 6.0,
          debt_to_equity: 2.1,
          promoter_holding_pct: 22.0,
          dividend_yield_pct: 0.0,
          inorganic_ma_flag: false,
        },
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    const ids = strongPlan.healthChecks.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['recentGrowth', 'profitability', 'orderBook', 'financialHealth']));
    expect(strongPlan.overallRating.score).toBeGreaterThan(weakFinancePlan.overallRating.score);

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
      expect.arrayContaining(['Live filings not available yet']),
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
    expect(growth.plainMeaning).not.toMatch(/last 10 years/i);
    expect(growth.plainMeaning).toMatch(/1\.4 years|1 year/i);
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

    const profit = plan.healthChecks.find((c) => c.id === 'profitability');
    const orders = plan.healthChecks.find((c) => c.id === 'orderBook');
    const debt = plan.healthChecks.find((c) => c.id === 'financialHealth');
    expect(profit.headlineValue).toContain('19.4%');
    expect(profit.headlineValue).not.toMatch(/14\.0% margin/);
    expect(orders.plainMeaning).not.toMatch(/14\.0% operating margin/);
    expect(debt.headlineValue).not.toMatch(/0\.50x debt/);
    expect(debt.headlineValue).toMatch(/41%/);
    expect(debt.plainMeaning).toMatch(/founders' stake only/i);
    expect(debt.statusLabel).not.toMatch(/yet/i);
  });

  it('treats reported zero debt as a strong no-debt balance sheet', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        fundamentals: {
          debt_to_equity: 0,
          promoter_holding_pct: 90,
          dividend_yield_pct: 2.5,
        },
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });
    const debt = plan.healthChecks.find((c) => c.id === 'financialHealth');
    expect(debt.hasData).toBe(true);
    expect(debt.headlineValue).toMatch(/0\.00x debt/);
    expect(debt.statusLabel).toMatch(/no reported debt|very strong balance sheet/i);
    expect(debt.plainMeaning).toMatch(/no debt/i);
    expect(debt.score).toBeGreaterThanOrEqual(90);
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
    expect(peer).toBeUndefined();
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
});
