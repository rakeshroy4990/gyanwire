import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDeepAnalysisPlan, buildLimitedEvidenceRating, groupHealthChecksIntoSections } from '../deepAnalysisPlan.js';
import { SCORECARD_METRICS } from '../deepAnalysisBusinessType.js';
import { MIN_SCORE_COVERAGE, weightsForBusinessType } from '../deepAnalysisScoreWeights.js';
import { scoreLabel } from '../deepAnalysisScoreLabel.js';
import { rankStanding } from '../deepAnalysisStanding.js';
import { scoreCompanyMetric } from '../deepAnalysisMetricScore.js';
import { buildAnalysisSummary } from '../deepAnalysisSummary.js';
import { analysisAvailability } from '../deepAnalysisAvailability.js';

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
    expect(plan.ratingBreakdown.score).toBe(plan.overallRating.score);
    const stage=plan.ratingBreakdown.stages[0];
    expect(stage.factors.reduce((sum,f)=>sum+f.points,0)).toBeCloseTo(stage.rawScore);
    expect(plan.ratingBreakdown.score).toBe(Math.min(plan.ratingBreakdown.beforeCap,plan.ratingBreakdown.cap ?? 100));
  });
});

describe('first-load core research rating', () => {
  const session = { asOf:'2026-12-28T13:00:00Z', latestCompletedSession:'2026-12-28' };
  const quote = { status:'ok', exchange:'NSE', price:100, currency:'INR', session:'2026-12-28',
    tradedAt:'2026-12-28T10:00:00Z', retrievedAt:'2026-12-28T12:59:00Z', source:'Yahoo Finance' };
  const filing = { period:'2026-09-30', publishedAt:'2026-11-12', source:'NSE Integrated Financial Filing' };
  const industrial = (overrides = {}) => priceStock({
    symbol:'FIRSTLOAD', exchange:'NSE', sector:'Industrials', industry:'Aerospace & Defense',
    source:'DUCKDB_YAHOO_CACHE_STALE', provenance:{origin:'VERIFIED_MARKET'}, marketSession:session,
    end_date:'2026-12-28', currentQuote:quote,
    fundamentals:{sector:'Industrials', industry:'Aerospace & Defense', revenue_yoy_pct:14.85,
      opm_pct:19.46, roe_pct:16.58, metricEvidence:{revenue_yoy_pct:filing,opm_pct:filing,roe_pct:filing}},
    ...overrides,
  });

  it('uses price history and actual filed financial checks without pretending specialized metrics exist', () => {
    const plan = planFor(industrial());
    expect(plan.businessType).toBe('order_driven');
    expect(plan.overallRating.score).toBeNull();
    expect(plan.researchRating).toMatchObject({ label:'Core research', marketChecks:5, companyScore:expect.any(Number) });
    const breakdown = plan.researchRating.breakdown;
    expect(breakdown.stages.map(s=>s.share)).toEqual([70,30]);
    for (const stage of breakdown.stages) {
      expect(stage.factors.reduce((sum,f)=>sum+f.weightPct,0)).toBeCloseTo(100);
      expect(stage.factors.reduce((sum,f)=>sum+f.points,0)).toBeCloseTo(stage.rawScore);
      expect(Math.round(stage.rawScore)).toBe(stage.score);
    }
    expect(breakdown.score).toBe(plan.researchRating.score);
    expect(plan.researchRating.companyChecks.map(metric => metric.id)).toEqual(['revenueGrowth','operatingMargin','roe']);
    expect(plan.researchRating.score).toBe(Math.round(0.7 * plan.researchRating.marketScore + 0.3 * plan.researchRating.companyScore));
    expect(plan.healthChecks.find(check => check.id === 'orderBook').score).toBeNull();
    expect(plan.actionAdviceBlocked).toBe(true);
    expect(plan.decision.state).toBe('BLOCKED');
  });

  it('provides a market-only rating when company data is missing without using a neutral placeholder as evidence', () => {
    const plan = planFor(industrial({fundamentals:null, currentQuote:{status:'missing'}}));
    expect(plan.researchRating).toMatchObject({label:'Market research',marketChecks:4,companyScore:null,companyChecks:[]});
    expect(plan.researchRating.breakdown.stages).toHaveLength(1);
    expect(plan.researchRating.breakdown.stages[0].factors).toHaveLength(4);
    expect(plan.researchRating.breakdown.stages[0].factors.some(f=>f.id==='trend')).toBe(false);
    expect(plan.researchRating.breakdown.stages[0].score).toBe(plan.researchRating.score);
    expect(plan.researchRating.marketCheckTitles).not.toContain('Price Direction Right Now');
    expect(plan.actionAdviceBlocked).toBe(true);
    expect(plan.position.currentPrice).toBeNull();
  });

  it('never promotes an unclassified listing with complete market checks to an overall company rating', () => {
    const plan = planFor(industrial({symbol:'UNCLASSIFIED', sector:'NSE/BSE', industry:null, fundamentals:null}));
    expect(plan.businessType).toBe('unknown');
    expect(plan.overallRating.score).toBeNull();
    expect(plan.overallRating.summary).toContain('Business classification is unverified');
    expect(plan.researchRating).toMatchObject({label:'Market research', marketChecks:5, companyScore:null});
    expect(plan.actionAdviceBlocked).toBe(true);
    expect(plan.verdict.summary).toContain('verified business type');
    expect(plan.decision.state).toBe('BLOCKED');
  });

  it('does not rate unverified sample data or a one-day archive', () => {
    expect(planFor(industrial({provenance:{origin:'UNKNOWN'}})).researchRating).toBeNull();
    expect(planFor(industrial({trading_days:1,fundamentals:null})).researchRating).toBeNull();
    expect(planFor(industrial({trading_days:1})).researchRating).toMatchObject({limited:true, marketChecks:0});
  });

  it.each(['Insurance - Life','Banks - Regional','Credit Services','Capital Markets','Software','Aerospace & Defense','Specialty Chemicals','Hotels'])(
    'recovers limited dated company evidence for %s with short market history', industry => {
      const observed={period:'2026-09-30', source:'YAHOO_LIVE_FUNDAMENTALS', retrievedAt:'2026-12-28T10:00:00Z'};
      const stock=industrial({symbol:industry==='Insurance - Life'?'LICI':'SPARSE', exchange:'BSE', listingId:123, isin:'INE000A01000',
        sector:'Financial Services',industry, trading_days:21, start_date:'2026-12-01',
        sma50:null,sma200:null,sma252:null,cagrPct:null,sharpeVsRf65:null,
        currentQuote:{...quote,exchange:'BSE'},
        fundamentals:{industry,roe_pct:40.57,metricEvidence:{roe_pct:observed}}});
      const plan=planFor(stock);
      expect(plan.overallRating.score).toBeNull();
      expect(plan.researchRating).toMatchObject({label:'ROE research',score:86,limited:true,provisional:true});
      expect(plan.researchRating.breakdown.stages[0].factors[0].evidence).toBe('40.57%');
      const summary=buildAnalysisSummary({stock,plan,availability:analysisAvailability(stock)});
      expect(summary.hero).toMatchObject({label:'Provisional · ROE research · 86/100',blocked:true,status:'info',reason:expect.stringContaining('Not an overall rating')});
      expect(plan.decision.state).toBe('BLOCKED');
      expect(plan.actionAdviceBlocked).toBe(true);
    });
  it('uses an independently supported growth rating if financial resilience and market history are missing',()=>{
    const stock=industrial({symbol:'LICI',industry:'Insurance - Life',sector:'Financial Services',trading_days:21,
      sma50:null,sma200:null,sma252:null,fundamentals:{industry:'Insurance - Life',
        earnings_yoy_pct:12,premium_growth_pct:15,metricEvidence:{earnings_yoy_pct:filing,premium_growth_pct:filing}}});
    const result=buildLimitedEvidenceRating({stock,businessType:'insurer',checks:[]});
    expect(result).toMatchObject({limited:true, label:'Business growth research',score:67});
    expect(result.breakdown.kind).toBe('limited_growth');
  });
  it('scores only a genuine remaining market check, never missing or future observations',()=>{
    const stock=industrial({trading_days:21,fundamentals:null,sma50:null,sma200:null,sma252:null});
    const checks=[{id:'timing',title:'Timing',score:84,status:'ok',hasData:true,headlineValue:'RSI 52'},
      {id:'trend',title:'Trend',score:99,status:'ok',hasData:true},
      {id:'safety',title:'Safety',score:99,status:'missing',hasData:false}];
    expect(buildLimitedEvidenceRating({stock,checks,businessType:'insurer',price:100})).toMatchObject({score:84,marketChecks:1,limited:true});
    expect(buildLimitedEvidenceRating({stock:{...stock,trading_days:1},checks,businessType:'insurer'})).toBeNull();
    expect(buildLimitedEvidenceRating({stock:{...stock,provenance:{origin:'UNKNOWN'}},checks,businessType:'insurer'})).toBeNull();
    expect(buildLimitedEvidenceRating({stock:{...stock,status:'SUSPENDED'},checks,businessType:'insurer'})).toBeNull();
  });

  it('does not pass stale, future or undated company metrics into the core score', () => {
    const stock = industrial();
    stock.fundamentals.metricEvidence = {
      revenue_yoy_pct:{...filing, period:'2025-09-30'},
      opm_pct:{...filing,publishedAt:'2027-01-01'},
      roe_pct:{...filing,publishedAt:null},
    };
    const plan = planFor(stock);
    expect(plan.researchRating.companyChecks).toEqual([]);
    expect(plan.researchRating.label).toBe('Market research');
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
        nii: 34000,
        nim: 3.4,
        roa_pct: 1.6,
      },
    }));
    const nnpa = bank.healthChecks.find((check) => check.id === 'nnpa');
    expect(nnpa.status).toBe('ok');
    expect(nnpa.value).toBe(0.4);
    expect(nnpa.score).toBe(84);
    expect(bank.healthChecks.find((check) => check.id === 'nii')).toMatchObject({ value: 34000, score: null });
    const nim = bank.healthChecks.find((check) => check.id === 'nim');
    expect(nim.score).toEqual(expect.any(Number));
  });

  it.each([
    ['costToIncome', [[0, 84], [45, 84], [45.01, 60], [55, 60], [55.01, 32], [106, 32], [-1, null]]],
    ['nnpa', [[0, 84], [0.5, 84], [0.51, 55], [1.5, 55], [1.51, 27], [-1, null], [101, null]]],
    ['cet1', [[14, 86], [13.99, 65], [11, 65], [10.99, 46], [8, 46], [7.99, 25], [-1, 25]]],
    ['casa', [[40, 84], [39.99, 60], [30, 60], [29.99, 34], [0, 34], [-1, null], [101, null]]],
  ])('scores bank %s at its band boundaries and preserves missing values', (id, cases) => {
    expect(scoreCompanyMetric(id, null)).toBeNull();
    expect(scoreCompanyMetric(id, ' ')).toBeNull();
    expect(scoreCompanyMetric(id, 'unavailable')).toBeNull();
    for (const [value, expected] of cases) {
      expect(scoreCompanyMetric(id, value), `${id} at ${value}%`).toBe(expected);
    }
  });

  it.each(['operatingMargin', 'ebitMargin', 'ebitdaMargin'])('scores actual margin for %s without inventing missing metrics', id => {
    expect(scoreCompanyMetric(id, null)).toBeNull();
    expect(scoreCompanyMetric(id, 20)).toBe(85);
    expect(scoreCompanyMetric(id, 12)).toBe(68);
    expect(scoreCompanyMetric(id, 5)).toBe(50);
    expect(scoreCompanyMetric(id, -1)).toBe(20);
  });
  it.each(['roe', 'roce'])('scores actual capital profitability for %s', id => {
    expect(scoreCompanyMetric(id, null)).toBeNull();
    expect(scoreCompanyMetric(id, 20)).toBe(86);
    expect(scoreCompanyMetric(id, 15)).toBe(72);
    expect(scoreCompanyMetric(id, 5)).toBe(40);
    expect(scoreCompanyMetric(id, -1)).toBe(25);
  });

  it('excludes undated and stale bank inputs while scoring other dated metrics', () => {
    const stock = priceStock({
      symbol: 'HDFCBANK',
      sector: 'Financial Services',
      marketSession: { asOf: '2026-12-26T06:30:00Z', latestCompletedSession: '2026-12-24' },
      fundamentals: {
        source: 'Issuer filing',
        nnpa_pct: 0.37,
        cet1_pct: 17.1,
        casa_pct: 31.6,
        cost_to_income_pct: 39.1,
        metricEvidence: {
          nnpa_pct: { period: '2026-09-30', publishedAt: '2026-10-17' },
          cet1_pct: { period: '2026-09-30' },
          casa_pct: { period: '2025-12-31', publishedAt: '2026-01-17' },
          cost_to_income_pct: { period: '2026-09-30', publishedAt: '2026-12-27' },
        },
      },
    });
    const checks = buildDeepAnalysisPlan({ stock }).healthChecks;
    expect(checks.find((check) => check.id === 'nnpa').score).toBe(84);
    for (const id of ['cet1', 'casa', 'costToIncome']) {
      expect(checks.find((check) => check.id === id).score).toBeNull();
    }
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

  it('reports fourth place separately from the business-quality score', () => {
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
    expect(ranked.rankPosition).toBe(4);
    expect(ranked.score).toBe(ranked.comparisonRows[0].currentScore);
    expect(ranked.score).toBeGreaterThan(0);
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
      if (section.id === 'standing') {
        expect(section).toMatchObject({
          score: null,
          coverageApplicable: 0,
          labelText: 'Needs at least 3 comparable peers',
        });
      } else if (section.score == null) {
        expect(section.labelText).toBe(section.reportedChecksCount === section.coverageApplicable
          ? 'Too few scored checks'
          : 'Not enough data');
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
