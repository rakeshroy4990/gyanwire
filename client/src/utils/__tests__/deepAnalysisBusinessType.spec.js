import { describe, expect, it } from 'vitest';
import { buildDeepAnalysisPlan } from '../deepAnalysisPlan.js';
import {
  buildCompanyScorecard,
  getBusinessType,
  pledgeApplies,
  valuationCheck,
  valuationView,
} from '../deepAnalysisBusinessType.js';
import { scoreValuationForType } from '../deepAnalysisMetricScore.js';

describe('getBusinessType', () => {
  it('maps sector and industry to the task types and leaves unmapped names unknown', () => {
    expect(getBusinessType({ sector: 'Financial Services', industry: 'Banks - Regional' })).toBe('bank');
    expect(getBusinessType({ sector: 'Financial Services', industry: 'Credit Services' })).toBe('nbfc');
    expect(getBusinessType({ sector: 'Financial Services', industry: 'Insurance - Life' })).toBe('insurer');
    expect(getBusinessType({ sector: 'Financial Services', industry: 'Capital Markets' })).toBe('market_services');
    expect(getBusinessType({ sector: 'Technology', industry: 'Information Technology Services' })).toBe('it_software');
    expect(getBusinessType({ sector: 'Industrials', industry: 'Aerospace & Defense' })).toBe('order_driven');
    expect(getBusinessType({ sector: 'Healthcare', industry: 'Drug Manufacturers - Specialty & Generic' })).toBe('general');
    expect(getBusinessType({ sector: 'Consumer Cyclical', industry: 'Lodging' })).toBe('asset_heavy_services');
    expect(getBusinessType({ sector: 'NSE/BSE', industry: '' })).toBe('unknown');
    expect(getBusinessType({})).toBe('unknown');
    expect(getBusinessType({ sector: 'Financial Services' })).toBe('unknown');
    expect(getBusinessType({ sector: 'IT' })).toBe('it_software');
    expect(getBusinessType({ sector: 'Silver' })).toBe('fund_or_trust');
    expect(getBusinessType({
      sector: 'Technology',
      industry: 'Information Technology Services',
      name: 'Computer Age Management Services Limited',
    })).toBe('market_services');
    expect(getBusinessType({
      sector: 'Technology',
      industry: 'Software - Application',
      name: 'Bank of Something Tech',
    })).toBe('it_software');
    expect(getBusinessType({ sector: 'Financial Services', industry: 'Mortgage Finance' })).toBe('nbfc');
    expect(getBusinessType({ sector: 'Financial Services', industry: 'Insurance Brokers' })).toBe('unknown');
    expect(getBusinessType({ sector: 'Industrials', industry: 'Engineering & Construction' })).toBe('unknown');
    expect(getBusinessType({ sector: 'Basic Materials', industry: 'Steel' })).toBe('unknown');
    expect(getBusinessType({ name: 'Some Unlisted Company' })).toBe('unknown');
  });

  it('lets the manual override file win over sector and industry', () => {
    expect(getBusinessType({
      symbol: 'TESTCAM',
      sector: 'Technology',
      industry: 'Information Technology Services',
      overrides: { TESTCAM: 'market_services' },
    })).toBe('market_services');
  });
});

describe('company scorecard', () => {
  it('shows bank metrics and never shows order book, operating margin, or debt/equity', () => {
    const rows = buildCompanyScorecard({
      businessType: 'bank',
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        as_of_date: '2026-09-30',
        nim: 3.4,
        opm_pct: 36.6,
        debt_to_equity: 0.97,
        revenue_yoy_pct: 12,
      },
    });
    const ids = rows.map((row) => row.id);
    expect(ids).toEqual([
      'nii',
      'loanDepositGrowth',
      'nim',
      'costToIncome',
      'roa',
      'gnpa',
      'nnpa',
      'cet1',
      'casa',
    ]);
    expect(rows.find((row) => row.id === 'nim')).toMatchObject({
      value: 3.4,
      status: 'ok',
      source: 'YAHOO_LIVE_FUNDAMENTALS',
      period: '2026-09-30',
    });
    expect(rows.find((row) => row.id === 'gnpa')).toMatchObject({
      value: null,
      headlineValue: 'Not available',
      status: 'missing',
    });
    const growth = buildCompanyScorecard({
      businessType: 'bank',
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        loan_growth_pct: 12,
        deposit_growth_pct: 9,
      },
    }).find((row) => row.id === 'loanDepositGrowth');
    expect(growth.headlineValue).toMatch(/12/);
    expect(growth.headlineValue).toMatch(/9/);
    expect(JSON.stringify(rows)).not.toMatch(/order book|operating margin|debt\/equity|debt vs/i);
  });

  it('does not treat a company number without a source as a filing', () => {
    const rows = buildCompanyScorecard({
      businessType: 'general',
      fundamentals: { revenue_yoy_pct: 11, as_of_date: '2026-09-30' },
    });
    expect(rows.find((row) => row.id === 'salesGrowth')).toMatchObject({
      value: null,
      status: 'missing',
      headlineValue: 'Not available',
    });
  });

  it('shows no company ratios for an unknown business or a fund', () => {
    expect(buildCompanyScorecard({ businessType: 'unknown', fundamentals: { revenue_yoy_pct: 8, source: 'X' } })).toEqual([]);
    expect(buildCompanyScorecard({ businessType: 'fund_or_trust', fundamentals: { pe: 20, source: 'X' } })).toEqual([]);
  });

  it('shows each business-type metric and never the banned ones', () => {
    const cases = [
      ['nbfc', ['aumGrowth', 'nim', 'roa', 'gnpa', 'creditCost', 'capitalRatio', 'borrowingMix'], /order book|\bcasa\b/i],
      ['insurer', ['premiumGrowth', 'vnbMargin', 'persistency', 'solvency'], /order book|debt\/equity|debt vs/i],
      ['market_services', ['revenueGrowth', 'operatingMargin', 'roe', 'volumeDriver', 'clientConcentration'], /order book/i],
      ['it_software', ['ccGrowth', 'ebitMargin', 'dealWins', 'attrition', 'cashConversion'], /raw-material|raw material/i],
      ['order_driven', ['orderBook', 'orderInflow', 'bookToBill', 'roce', 'receivableDays', 'cashConversion'], null],
      ['general', ['salesGrowth', 'ebitdaMargin', 'roce', 'debtEquity', 'interestCover', 'workingCapitalDays', 'cashConversion'], /order book/i],
      ['asset_heavy_services', ['occupancy', 'ebitdaMargin', 'leaseAdjustedDebt', 'cashFlow'], /order book/i],
    ];
    for (const [businessType, ids, banned] of cases) {
      const rows = buildCompanyScorecard({
        businessType,
        fundamentals: { source: 'YAHOO_LIVE_FUNDAMENTALS', as_of_date: '2026-09-30' },
      });
      expect(rows.map((row) => row.id)).toEqual(ids);
      expect(rows.every((row) => row.headlineValue === 'Not available')).toBe(true);
      if (banned) expect(JSON.stringify(rows)).not.toMatch(banned);
    }
  });

  it('does not treat operating margin as EBITDA or constant-currency growth', () => {
    const general = buildCompanyScorecard({
      businessType: 'general',
      fundamentals: { source: 'YAHOO_LIVE_FUNDAMENTALS', opm_pct: 22, revenue_yoy_pct: 11 },
    });
    expect(general.find((row) => row.id === 'ebitdaMargin')).toMatchObject({
      value: null,
      headlineValue: 'Not available',
    });
    expect(general.find((row) => row.id === 'salesGrowth').value).toBe(11);
    const software = buildCompanyScorecard({
      businessType: 'it_software',
      fundamentals: { source: 'YAHOO_LIVE_FUNDAMENTALS', revenue_yoy_pct: 11, opm_pct: 22 },
    });
    expect(software.find((row) => row.id === 'ccGrowth')).toMatchObject({
      value: null,
      headlineValue: 'Not available',
    });
    expect(software.find((row) => row.id === 'ebitMargin')).toMatchObject({
      value: null,
      headlineValue: 'Not available',
    });
  });
});

describe('promoter pledge', () => {
  it('applies only when promoter holding is above zero', () => {
    expect(pledgeApplies({ promoter_holding_pct: 0, promoter_pledge_pct: 12 })).toBe(false);
    expect(pledgeApplies({ promoter_pledge_pct: 12 })).toBe(false);
    expect(pledgeApplies({ promoter_holding_pct: 0.31, promoter_pledge_pct: 0 })).toBe(true);
  });

  it('does not show a pledge figure that has no filing source', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'TESTCO',
        found: true,
        source: 'YAHOO_LIVE',
        sector: 'Chemicals',
        yearsRequested: 10,
        trading_days: 252,
        last_raw_close: 100,
        cagrPct: 10,
        recentSeries: [{ trade_date: '2026-12-24', raw_close: 100, split_adj_close: 100 }],
        fundamentals: {
          sector: 'Chemicals',
          promoter_holding_pct: 14,
          promoter_pledge_pct: 40,
        },
      },
      holding: null,
      totalPortfolioInr: 100000,
    });
    expect(plan.healthChecks.some((check) => check.id === 'ownership')).toBe(false);
    expect(JSON.stringify(plan.healthChecks)).not.toMatch(/pledged/i);
  });
});

describe('valuation by business type', () => {
  it('values a bank with P/B and ROE, and does not use P/E', () => {
    const view = valuationView({
      businessType: 'bank',
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        pe: 18.8,
        pb: 2.2,
        roe_pct: 14,
        pb_median_5y: 2.5,
      },
    });
    expect(view.method).toBe('pb_roe');
    expect(view.usesPe).toBe(false);
    expect(view.headlineValue).toMatch(/P\/B/);
    expect(view.headlineValue).not.toMatch(/P\/E/);
    expect(view.ownMedianNote).toMatch(/5-year/);
  });

  it('values an insurer with P/EV and leaves the figure unavailable when P/EV is missing', () => {
    const view = valuationView({
      businessType: 'insurer',
      fundamentals: { source: 'YAHOO_LIVE_FUNDAMENTALS', pe: 70, pb: 8 },
    });
    expect(view.method).toBe('pev');
    expect(view.usesPe).toBe(false);
    expect(view.headlineValue).toBe('Not available');
  });

  it('scores valuation from the stock’s own 5-year median and same-type peers, not a fixed P/E band', () => {
    const cheapVsOwn = scoreValuationForType('general', {
      source: 'YAHOO_LIVE_FUNDAMENTALS',
      pe: 12,
      pe_median_5y: 20,
      pb: 4,
    });
    const dearVsOwn = scoreValuationForType('general', {
      source: 'YAHOO_LIVE_FUNDAMENTALS',
      pe: 40,
      pe_median_5y: 20,
      pb: 1,
    });
    expect(cheapVsOwn).toEqual(expect.any(Number));
    expect(dearVsOwn).toEqual(expect.any(Number));
    expect(cheapVsOwn).toBeGreaterThan(dearVsOwn);
    expect(scoreValuationForType('general', {
      source: 'YAHOO_LIVE_FUNDAMENTALS',
      pe: 12,
      pb: 1.2,
    })).toBeNull();
    const withPeers = valuationCheck('general', {
      source: 'YAHOO_LIVE_FUNDAMENTALS',
      as_of_date: '2026-09-30',
      pe: 18,
      pb: 2,
    }, '2026-12-26', { peerPeMedian: 24, peerPbMedian: 3 });
    expect(withPeers.plainMeaning).toMatch(/same-type peer/i);
    expect(withPeers.score).toEqual(expect.any(Number));
  });

  it('scores an insurer from P/EV against its own median when that figure exists', () => {
    expect(scoreValuationForType('insurer', {
      source: 'YAHOO_LIVE_FUNDAMENTALS',
      pe: 70,
      pb: 8,
    })).toBeNull();
    const scored = scoreValuationForType('insurer', {
      source: 'YAHOO_LIVE_FUNDAMENTALS',
      pev: 1.4,
      pev_median_5y: 2.0,
    });
    expect(scored).toEqual(expect.any(Number));
  });

  it('gives a loss-maker no P/E', () => {
    const view = valuationView({
      businessType: 'general',
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        pe: -4,
        eps_ttm: -2,
        net_income: -10,
        pb: 1.4,
      },
    });
    expect(view.usesPe).toBe(false);
    expect(view.headlineValue).not.toMatch(/P\/E/);
  });
});

describe('Deep Analysis scorecard wiring', () => {
  const baseStock = {
    symbol: 'TESTCO',
    found: true,
    source: 'YAHOO_LIVE',
    yearsRequested: 10,
    trading_days: 252,
    start_date: '2026-01-02',
    end_date: '2026-12-24',
    last_raw_close: 100,
    cagrPct: 10,
    recentSeries: [{ trade_date: '2026-12-24', raw_close: 100, split_adj_close: 100 }],
  };

  it('puts the business type on StockInput and keeps bank never-show metrics off the plan', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        ...baseStock,
        sector: 'Financial Services',
        fundamentals: {
          sector: 'Financial Services',
          industry: 'Banks - Regional',
          source: 'YAHOO_LIVE_FUNDAMENTALS',
          as_of_date: '2026-09-30',
          opm_pct: 36.6,
          debt_to_equity: 0.97,
          revenue_yoy_pct: 12,
          pb: 2.2,
          roe_pct: 14,
          pe: 18,
          promoter_holding_pct: 0,
          promoter_pledge_pct: 12,
        },
      },
      holding: { symbol: 'TESTCO', quantity: 10, price: 100, averagePrice: 90 },
      totalPortfolioInr: 100000,
    });
    expect(plan.stockInput.businessType).toBe('bank');
    const blob = JSON.stringify(plan.healthChecks);
    expect(plan.healthChecks.some((check) => check.id === 'orderBook')).toBe(false);
    expect(blob).not.toMatch(/order book|operating margin|debt vs own money/i);
    expect(plan.healthChecks.some((check) => check.id === 'ownership')).toBe(false);
    expect(plan.healthChecks.some((check) => check.id === 'nim')).toBe(true);
  });

  it('shows only price and risk checks when the business type is unknown', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        ...baseStock,
        sector: 'NSE/BSE',
        fundamentals: { sector: 'NSE/BSE', revenue_yoy_pct: 20, pe: 15, source: 'YAHOO_LIVE_FUNDAMENTALS' },
      },
      holding: null,
      totalPortfolioInr: 100000,
    });
    expect(plan.stockInput.businessType).toBe('unknown');
    expect(plan.healthChecks.some((check) => ['recentGrowth', 'profitability', 'orderBook', 'financialHealth', 'valuation'].includes(check.id))).toBe(false);
    expect(plan.healthChecks.some((check) => check.id === 'trend')).toBe(true);
  });

  it('classifies a silver fund from sector and keeps company ratios off the plan', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        ...baseStock,
        symbol: 'TESTFUND',
        sector: 'Silver',
        fundamentals: { sector: 'Silver', pe: 20, revenue_yoy_pct: 4, source: 'YAHOO_LIVE_FUNDAMENTALS' },
      },
      holding: null,
      totalPortfolioInr: 100000,
    });
    expect(plan.stockInput.businessType).toBe('fund_or_trust');
    expect(plan.healthChecks.some((check) => ['salesGrowth', 'valuation', 'nim', 'roe'].includes(check.id))).toBe(false);
    expect(plan.healthChecks.some((check) => check.id === 'trend')).toBe(true);
    expect(plan.overallRating.basisNote).not.toMatch(/company filings/i);
  });
});
