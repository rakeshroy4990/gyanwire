import { describe, expect, it } from 'vitest';
import { buildAnalysisSummary } from '../deepAnalysisSummary.js';
import { analysisAvailability } from '../deepAnalysisAvailability.js';
import { buildDeepAnalysisPlan } from '../deepAnalysisPlan.js';
import { requestedWindowReturn, availableHistoryReturn } from '../deepAnalysisReturns.js';

const asOf = '2026-12-27T10:00:00Z';
const company = (symbol, sector, industry) => ({
  symbol, found: true, source: 'DUCKDB_YAHOO_CACHE', yearsRequested: 10,
  start_date: '2020-10-01', end_date: '2026-12-24', trading_days: 1537,
  first_tr_close: 250, last_tr_close: 875, last_raw_close: 875,
  annualizedVolPct: 22, maxDrawdownPct: -25, sma50: 830, sma252: 810, rsi14: 55,
  marketSession: { asOf, latestCompletedSession: '2026-12-24' },
  fundamentals: { sector, industry, source: 'YAHOO_LIVE_FUNDAMENTALS', as_of_date: '2026-09-30',
    revenue_yoy_pct: 12.3, fetchedAt: '2026-12-27T09:55:00Z',
    metricEvidence: { revenue_yoy_pct: { period: '2026-09-30', retrievedAt: '2026-12-27T09:55:00Z', source: 'YAHOO_LIVE_FUNDAMENTALS' } },
  },
});
describe('stock-agnostic available growth', () => {
  it.each(['INSURER','BANK','INDUSTRIAL'])('does not award a short-history safety or neutral trend score for %s',symbol=>{
    const stock={...company(symbol,'Basic Materials','Specialty Chemicals'),start_date:'2026-12-01',
      end_date:'2026-12-24',trading_days:18,sma50:null,sma252:null,annualizedVolPct:15,maxDrawdownPct:-3};
    const plan=buildDeepAnalysisPlan({stock});
    expect(plan.healthChecks.find(check=>check.id==='trend')).toMatchObject({score:null,hasData:false});
    expect(plan.healthChecks.find(check=>check.id==='safety')).toMatchObject({score:null,hasData:true,statusLabel:'Short-window observation — longer history needed'});
    expect(plan.healthChecks.find(check=>check.id==='reward').score).toBeNull();
    const summary=buildAnalysisSummary({stock,plan,availability:analysisAvailability(stock),forecast:{status:'unavailable',analystReason:'stale'}});
    expect(summary.rows.find(r=>r.id==='price')).toMatchObject({label:'Limited history',state:'partial'});
    expect(summary.rows.find(r=>r.id==='outlook').reason).toBe('Stale analyst targets');
  });

  it.each([
    ['CAMS', 'Financial Services', 'Financial Data & Stock Exchanges'],
    ['NEWCHEM', 'Basic Materials', 'Specialty Chemicals'],
  ])('scores actual adjusted-price growth for %s without claiming a ten-year return', (symbol, sector, industry) => {
    const stock = company(symbol, sector, industry);
    const plan = buildDeepAnalysisPlan({ stock });
    const growth = plan.healthChecks.find(check => check.id === 'growth');
    expect(growth.score).toEqual(expect.any(Number));
    expect(growth.headlineValue).toMatch(/available history/);
    expect(growth.plainMeaning).toMatch(/6\.1 years/);
    expect(growth.plainMeaning).toMatch(/not a 10-year return/);
    expect(growth.headlineValue).toContain('22.8%');
    const revenue = plan.healthChecks.find(check => ['revenueGrowth', 'salesGrowth'].includes(check.id));
    expect(revenue).toMatchObject({ headlineValue: '12.3%', score: expect.any(Number), statusLabel: 'Provider-based score', provisional: true });
    expect(revenue.plainMeaning).toContain('Filing publication date is unavailable');
  });

  it('produces an honestly labelled provisional overall rating from actual observed CAMS-like figures', () => {
    const stock = company('CAMS', 'Financial Services', 'Financial Data & Stock Exchanges');
    Object.assign(stock.fundamentals, { roe_pct: 24.1, opm_pct: 42.1, pe: 35.2, pb: 9.4 });
    for (const key of ['roe_pct', 'opm_pct', 'pe', 'pb']) {
      stock.fundamentals.metricEvidence[key] = { period: '2026-09-30', retrievedAt: '2026-12-27T09:55:00Z', source: 'YAHOO_LIVE_FUNDAMENTALS' };
    }
    const plan = buildDeepAnalysisPlan({ stock, holding: { quantity: 100, sellableQty: 100, price: 875, averagePrice: 700 } });
    expect(plan.overallRating).toMatchObject({
      provisional: true, score: expect.any(Number), coverageUsed: 7, coverageApplicable: 11,
      verifiedCoverage: { coverageUsed: 4, coverageApplicable: 11 },
    });
    expect(plan.overallRating.label).toMatch(/^Provisional/);
    expect(plan.overallRating.basisNote).toContain('filing-based trade sizing remains paused');
    expect(plan.ratingSections.find(section => section.id === 'growth')).toMatchObject({ coverageLabel: '2 / 2', provisional: true });
    expect(plan.healthChecks.find(check => check.id === 'roe')).toMatchObject({ score: 86, provisional: true });
    expect(plan.healthChecks.find(check => check.id === 'operatingMargin')).toMatchObject({ score: 85, provisional: true });
    expect(plan.healthChecks.find(check => check.id === 'valuation')).toMatchObject({ score: null, headlineValue: 'P/E 35.20x · P/B 9.40x' });
    expect(plan.healthChecks.find(check => check.id === 'volumeDriver').score).toBeNull();
    expect(plan.healthChecks.find(check => check.id === 'clientConcentration').score).toBeNull();
    expect(plan.healthChecks.find(check => check.id === 'reward').headlineValue).toContain('actual 6.1 years');
    expect(plan.verdict.score).toBeNull();
    expect(plan.actionAdviceBlocked).toBe(true);
    expect(plan.nextSteps).toEqual([]);
    expect(stock.fundamentals.metricEvidence.revenue_yoy_pct.publishedAt).toBeUndefined();
  });

  it('does not use stale, unknown-source, or mixed-source undated observations for a live score', () => {
    const stock = company('CAMS', 'Financial Services', 'Financial Data & Stock Exchanges');
    stock.fundamentals.metricEvidence.revenue_yoy_pct.retrievedAt = '2026-12-10T09:55:00Z';
    stock.fundamentals.roe_pct = 24;
    stock.fundamentals.opm_pct = 40;
    stock.fundamentals.metricEvidence.roe_pct = { period: '2026-09-30', retrievedAt: '2026-12-27T09:55:00Z', source: 'Unverified fixture' };
    stock.fundamentals.metricEvidence.opm_pct = { period: '2026-09-30', source: 'YAHOO_LIVE_FUNDAMENTALS' };
    const plan = buildDeepAnalysisPlan({ stock });
    for (const id of ['revenueGrowth', 'roe', 'operatingMargin']) {
      expect(plan.healthChecks.find(check => check.id === id).score).toBeNull();
    }
    expect(plan.overallRating.score).toBeNull();
    expect(plan.overallRating.availableEvidenceScore).toEqual(expect.any(Number));
    expect(plan.overallRating.missingCheckTitles).toContain('Revenue growth');
  });

  it('scores the actual published revenue metric when publication evidence is available', () => {
    const stock = company('CAMS', 'Financial Services', 'Financial Data & Stock Exchanges');
    stock.fundamentals.metricEvidence.revenue_yoy_pct.publishedAt = '2026-11-01';
    const plan = buildDeepAnalysisPlan({ stock });
    expect(plan.healthChecks.find(check => check.id === 'revenueGrowth'))
      .toMatchObject({ headlineValue: '12.3%', score: expect.any(Number), statusLabel: 'Reported' });
    expect(plan.ratingSections.find(section => section.id === 'growth').coverageLabel).toBe('2 / 2');
  });

  it('keeps the requested return separate and rejects sparse/missing/recent history', () => {
    const args = { startDate: '2020-10-01', endDate: '2026-12-24', tradingDays: 1537, firstAdjClose: 250, lastAdjClose: 875 };
    expect(requestedWindowReturn({ ...args, yearsRequested: 10 }).returnPct).toBeNull();
    expect(availableHistoryReturn(args)).toBeCloseTo(22.8, 1);
    expect(availableHistoryReturn({ ...args, tradingDays: 120 })).toBeNull();
    expect(availableHistoryReturn({ ...args, tradingDays: 300 })).toBeNull();
    expect(availableHistoryReturn({ ...args, firstAdjClose: null })).toBeNull();
    expect(availableHistoryReturn({ ...args, startDate: '2026-06-01' })).toBeNull();
  });

  it('does not expose a provider observation received after the market snapshot', () => {
    const stock = company('CAMS', 'Financial Services', 'Financial Data & Stock Exchanges');
    stock.fundamentals.metricEvidence.revenue_yoy_pct.retrievedAt = '2026-12-27T10:01:00Z';
    const revenue = buildDeepAnalysisPlan({ stock }).healthChecks.find(check => check.id === 'revenueGrowth');
    expect(revenue.score).toBeNull();
    expect(revenue.headlineValue).toBe('Not available');
  });
});
