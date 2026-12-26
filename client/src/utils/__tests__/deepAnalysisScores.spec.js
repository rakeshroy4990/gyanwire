import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDeepAnalysisPlan, groupHealthChecksIntoSections } from '../deepAnalysisPlan.js';
import { SCORECARD_METRICS } from '../deepAnalysisBusinessType.js';
import { MIN_SCORE_COVERAGE, weightsForBusinessType } from '../deepAnalysisScoreWeights.js';
import { scoreLabel } from '../deepAnalysisScoreLabel.js';
import { rankStanding } from '../deepAnalysisStanding.js';

const BUSINESS_TYPES = [
  'bank',
  'nbfc',
  'insurer',
  'market_services',
  'it_software',
  'order_driven',
  'general',
  'asset_heavy_services',
  'fund_or_trust',
  'unknown',
];

function priceStock(overrides = {}) {
  return {
    symbol: 'TESTCO',
    sector: 'Chemicals',
    found: true,
    source: 'YAHOO_LIVE',
    yearsRequested: 10,
    trading_days: 2520,
    start_date: '2016-12-26',
    end_date: '2026-12-24',
    last_raw_close: 100,
    drawdownRecovered: true,
    cagrPct: 12,
    annualizedVolPct: 18,
    maxDrawdownPct: -22,
    rsi14: 52,
    sma50: 98,
    sma200: 94,
    sma252: 94,
    sharpeVsRf65: 0.4,
    adv20_inr: 20e7,
    recentSeries: Array.from({ length: 220 }, (_, i) => {
      const close = 100 - i * 0.05;
      return {
        trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
        split_adj_close: close,
        raw_close: close,
        raw_high: close + 1,
        raw_low: close - 1,
      };
    }),
    ...overrides,
  };
}

function planFor(stock, extra = {}) {
  return buildDeepAnalysisPlan({
    stock,
    holding: null,
    totalPortfolioInr: 1000000,
    cashAvailableInr: 100000,
    ...extra,
  });
}

function weightedMean(checks, weights) {
  let weightedSum = 0;
  let weightTotal = 0;
  for (const check of checks) {
    if (check.status !== 'ok' || check.score == null) continue;
    const weight = weights[check.id];
    if (weight == null) continue;
    weightedSum += check.score * weight;
    weightTotal += weight;
  }
  if (!weightTotal) return null;
  return Math.min(99, Math.max(1, Math.round(weightedSum / weightTotal)));
}

describe('Task 4 weights files', () => {
  it('keeps one weights file per business type and loads those weights', () => {
    for (const type of BUSINESS_TYPES) {
      const path = new URL(`../score-weights/${type}.js`, import.meta.url);
      expect(existsSync(path), type).toBe(true);
      const source = readFileSync(path, 'utf8');
      expect(source.length).toBeGreaterThan(0);
      const weights = weightsForBusinessType(type);
      expect(weights).toEqual(expect.any(Object));
      expect(Object.keys(weights).length).toBeGreaterThan(0);
    }
  });

  it('puts the business-type weights on the plan so the page can show them', () => {
    const plan = planFor(priceStock({
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Chemicals',
        revenue_yoy_pct: 11,
        debt_to_equity: 0.3,
        interest_coverage: 4,
        pe: 18,
        pb: 2.1,
      },
    }));
    expect(plan.businessType).toBe('general');
    expect(plan.scoreWeights).toEqual(weightsForBusinessType('general'));
    expect(plan.scoreWeights.salesGrowth).toEqual(expect.any(Number));
  });
});

describe('Task 4 area scores and coverage', () => {
  it('scores an area as the weighted mean of ok checks and reports coverage', () => {
    const weights = { growth: 0.14, salesGrowth: 0.15, recentGrowth: 0.10 };
    const sections = groupHealthChecksIntoSections([
      { id: 'growth', score: 90, hasData: true, status: 'ok' },
      { id: 'salesGrowth', score: 50, hasData: true, status: 'ok' },
      { id: 'recentGrowth', score: null, hasData: false, status: 'missing' },
    ], 'general');
    const growth = sections.find((section) => section.id === 'growth');
    expect(growth.coverageUsed).toBe(2);
    expect(growth.coverageApplicable).toBe(3);
    expect(growth.coverageLabel).toBe('2 / 3');
    expect(growth.score).toBe(weightedMean(growth.checks, weightsForBusinessType('general')));
    expect(growth.score).toBe(weightedMean(growth.checks, { ...weightsForBusinessType('general'), ...weights }));
  });

  it('leaves a missing check out of the area mean and never scores it as zero', () => {
    const sections = groupHealthChecksIntoSections([
      { id: 'trend', score: 74, hasData: true, status: 'ok' },
      { id: 'safety', score: null, hasData: false, status: 'missing' },
      { id: 'reward', score: 60, hasData: true, status: 'ok' },
      { id: 'timing', score: 84, hasData: true, status: 'ok' },
    ], 'general');
    const price = sections.find((section) => section.id === 'price');
    expect(price.checks.find((check) => check.id === 'safety').score).toBeNull();
    expect(price.coverageUsed).toBe(3);
    expect(price.coverageApplicable).toBe(4);
    expect(price.score).toBe(weightedMean(price.checks, weightsForBusinessType('general')));
  });

  it('hides the headline score when coverage is below the starting 60% line', () => {
    expect(MIN_SCORE_COVERAGE).toBe(0.6);
    const plan = planFor(priceStock({
      cagrPct: null,
      annualizedVolPct: null,
      maxDrawdownPct: null,
      rsi14: null,
      sharpeVsRf65: null,
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Chemicals',
      },
    }));
    expect(plan.overallRating.coverageUsed / plan.overallRating.coverageApplicable).toBeLessThan(0.6);
    expect(plan.overallRating.score).toBeNull();
    expect(plan.overallRating.label).toBe('Not enough data');
    expect(plan.verdict.score).toBeNull();
  });

  it('shows a headline score when coverage is at least 60%', () => {
    const plan = planFor(priceStock({
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Chemicals',
        revenue_yoy_pct: 14,
        ebitda_margin_pct: 18,
        roce_pct: 16,
        debt_to_equity: 0.25,
        interest_coverage: 5,
        working_capital_days: 40,
        cfo_to_pat: 1.1,
        net_income: 200,
        pe: 16,
        pb: 2.4,
      },
    }));
    expect(plan.overallRating.coverageApplicable).toBeGreaterThan(0);
    expect(plan.overallRating.coverageUsed / plan.overallRating.coverageApplicable).toBeGreaterThanOrEqual(0.6);
    expect(plan.overallRating.score).toEqual(expect.any(Number));
    expect(plan.overallRating.label).not.toBe('Not enough data');
  });
});

describe('Task 4 scorecard checks', () => {
  it('scores a sourced sales-growth check and leaves a metric with no existing formula unscored', () => {
    const plan = planFor(priceStock({
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Chemicals',
        revenue_yoy_pct: 12,
        nnpa: 0.4,
        industry: 'Specialty Chemicals',
      },
    }));
    const sales = plan.healthChecks.find((check) => check.id === 'salesGrowth');
    expect(sales.status).toBe('ok');
    expect(sales.score).toEqual(expect.any(Number));
    expect(sales.score).not.toBe(0);

    const bank = planFor(priceStock({
      sector: 'Financial Services',
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Financial Services',
        industry: 'Banks - Regional',
        nnpa: 0.4,
        nim: 3.4,
        roa_pct: 1.6,
      },
    }));
    const nnpa = bank.healthChecks.find((check) => check.id === 'nnpa');
    expect(nnpa.status).toBe('ok');
    expect(nnpa.value).toBe(0.4);
    expect(nnpa.score).toBeNull();
    const nim = bank.healthChecks.find((check) => check.id === 'nim');
    expect(nim.score).toEqual(expect.any(Number));
  });

  it('does not score a stale filing', () => {
    const plan = planFor(priceStock({
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2025-01-01',
        sector: 'Chemicals',
        revenue_yoy_pct: 20,
        pe: 12,
      },
    }));
    const sales = plan.healthChecks.find((check) => check.id === 'salesGrowth');
    expect(sales.status).toBe('stale');
    expect(sales.score).toBeNull();
  });

  it('does not score a bank order book or a missing metric as zero', () => {
    const plan = planFor(priceStock({
      sector: 'Financial Services',
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Financial Services',
        industry: 'Banks - Regional',
        pb: 2.2,
        roe_pct: 14,
      },
    }));
    expect(plan.healthChecks.some((check) => check.id === 'orderBook')).toBe(false);
    for (const check of plan.healthChecks) {
      if (check.status === 'missing' || check.hasData === false) {
        expect(check.score).toBeNull();
      }
    }
  });
});

describe('Task 4 standing', () => {
  const generalPeer = (symbol, sales) => ({
    symbol,
    sector: 'Chemicals',
    fundamentals: {
      source: 'YAHOO_LIVE_FUNDAMENTALS',
      as_of_date: '2026-09-30',
      sector: 'Chemicals',
      revenue_yoy_pct: sales,
      debt_to_equity: 0.4,
      pe: 18,
    },
  });

  it('does not rank from a scoreboard composite across all tracked stocks', () => {
    const plan = planFor(priceStock({
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Chemicals',
        revenue_yoy_pct: 10,
      },
    }), { scoreRow: { compositeScore: 88, qualityZ: 0.4, growthZ: 0.2 } });
    const standing = plan.healthChecks.find((check) => check.id === 'peerRank');
    expect(standing?.score ?? null).toBeNull();
    expect(JSON.stringify(plan.healthChecks)).not.toMatch(/Stronger than \d+% of tracked stocks/);
  });

  it('gives no rank when fewer than 3 same-type peers share the same metrics', () => {
    const stock = priceStock({
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Chemicals',
        revenue_yoy_pct: 16,
        pe: 15,
      },
    });
    const ranked = rankStanding({
      stock,
      peers: [generalPeer('PEERA', 8), generalPeer('PEERB', 11)],
    });
    expect(ranked.score).toBeNull();
    expect(ranked.peerCount).toBe(2);
    const plan = planFor(stock, { peers: [generalPeer('PEERA', 8), generalPeer('PEERB', 11)] });
    const standing = plan.healthChecks.find((check) => check.id === 'peerRank');
    expect(standing.score).toBeNull();
    expect(standing.statusLabel).toMatch(/no rank|not enough peers|fewer than 3/i);
  });

  it('keeps a zero standing percentile as 0', () => {
    const stock = priceStock({
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Chemicals',
        revenue_yoy_pct: 1,
        pe: 40,
      },
    });
    const peers = [
      generalPeer('PEERA', 20),
      generalPeer('PEERB', 22),
      generalPeer('PEERC', 24),
    ];
    const ranked = rankStanding({ stock, peers });
    expect(ranked.peerCount).toBe(3);
    expect(ranked.score).toBe(0);
  });

  it('ranks within the same business type using the same metrics', () => {
    const stock = priceStock({
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Chemicals',
        revenue_yoy_pct: 18,
        pe: 14,
      },
    });
    const peers = [
      generalPeer('PEERA', 4),
      generalPeer('PEERB', 9),
      generalPeer('PEERC', 12),
      {
        symbol: 'BANKPEER',
        sector: 'Financial Services',
        fundamentals: {
          source: 'YAHOO_LIVE_FUNDAMENTALS',
          as_of_date: '2026-09-30',
          sector: 'Financial Services',
          industry: 'Banks - Regional',
          revenue_yoy_pct: 40,
          pb: 1.2,
          roe_pct: 16,
        },
      },
    ];
    const ranked = rankStanding({ stock, peers });
    expect(ranked.peerCount).toBeGreaterThanOrEqual(3);
    expect(ranked.score).toEqual(expect.any(Number));
    expect(ranked.businessType).toBe('general');
    const plan = planFor(stock, { peers });
    const standing = plan.healthChecks.find((check) => check.id === 'peerRank');
    expect(standing.score).toBe(ranked.score);
    expect(standing.statusLabel).toMatch(/same/i);
    expect(standing.statusLabel).not.toMatch(/tracked stocks/);
  });
});

describe('Task 4 labels and buyability', () => {
  it('turns a score into one label and uses that label on area ratings', () => {
    expect(scoreLabel(null)).toMatchObject({ label: 'Not enough data' });
    expect(scoreLabel(80).label).toBe(scoreLabel(68).label);
    expect(scoreLabel(50).label).not.toBe(scoreLabel(80).label);
    expect(scoreLabel(20).label).not.toBe(scoreLabel(50).label);
    const plan = planFor(priceStock({
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Chemicals',
        revenue_yoy_pct: 14,
        debt_to_equity: 0.2,
        interest_coverage: 6,
        pe: 15,
        pb: 2,
        cfo_to_pat: 1,
        net_income: 80,
        working_capital_days: 35,
      },
    }));
    for (const section of plan.ratingSections) {
      if (section.score == null) {
        expect(section.labelText).toBe('Not enough data');
      } else {
        expect(section.labelText).toBe(scoreLabel(section.score).label);
        expect(section.tone).toBe(scoreLabel(section.score).tone);
      }
    }
  });

  it('removes the duplicate buyability check from the plan', () => {
    const plan = planFor(priceStock({
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        sector: 'Chemicals',
        revenue_yoy_pct: 10,
        pe: 18,
      },
    }));
    expect(plan.healthChecks.some((check) => check.id === 'buyability')).toBe(false);
    expect(plan.healthChecks.some((check) => check.id === 'timing')).toBe(true);
    expect(plan.ratingSections.flatMap((section) => section.checks.map((check) => check.id))).not.toContain('buyability');
    expect(weightsForBusinessType('general').buyability).toBeUndefined();
  });
});

describe('Task 4 scorecard metric ids stay aligned with type files', () => {
  it('lists a weight for each scorecard metric of that business type', () => {
    for (const type of BUSINESS_TYPES) {
      const weights = weightsForBusinessType(type);
      for (const [id] of SCORECARD_METRICS[type] || []) {
        expect(weights[id], `${type}.${id}`).toEqual(expect.any(Number));
      }
    }
  });
});
