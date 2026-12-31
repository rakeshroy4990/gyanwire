import { describe, expect, it } from 'vitest';
import { buildFinancialGrowth, growthMetricScore } from '../deepAnalysisGrowth.js';

const asOf = '2026-12-28T15:00:00Z';
const company = (symbol, value = 20) => {
  const fundamentals = { sector: 'Basic Materials', industry: 'Specialty Chemicals', metricEvidence: {} };
  for (const id of ['revenue', 'profit', 'eps', 'cfo', 'fcf', 'operating_income']) {
    const key = `growth_${id}_3y_pct`;
    fundamentals[key] = value;
    fundamentals.metricEvidence[key] = { period: '2026-03-31', comparisonPeriod: '2023-03-31',
      basis: 'annual_statement', source: 'YAHOO_LIVE_FUNDAMENTALS', retrievedAt: '2026-12-28T12:00:00Z' };
  }
  return { symbol, found: true, fundamentals };
};

describe('financial business growth', () => {
  it('scores independent annual growth and compares same-panel industry peers', () => {
    const growth = buildFinancialGrowth({ stock: company('SELF'), peers: [
      company('A', 30), company('B', 10), company('C', 15), company('C', 40),
      { ...company('D', 50), fundamentals: { ...company('D').fundamentals, industry: 'Other Chemicals' } },
    ], asOf });
    expect(growth).toMatchObject({ score: 8, coverage: 100, rank: 2, rankScore: 8, provisional: true });
    expect(growth.ranking.map(row => row.symbol)).toEqual(['A', 'SELF', 'C', 'B']);
    expect(growth.rows.find(r => r.id === 'eps').values[3].value).toBe(20);
    expect(growthMetricScore(-100)).toBe(0);
    expect(growthMetricScore(200)).toBe(10);
  });
  it('shows a small common growth panel without manufacturing a rank',()=>{
    const result=buildFinancialGrowth({stock:company('SELF'),peers:[company('A',30),company('B',10)],asOf});
    expect(result.rank).toBeNull();
    expect(result.ranking).toEqual([]);
    expect(result.comparisonSample.map(r=>r.symbol)).toEqual(['A','SELF','B']);
    expect(result.samplePanel.length).toBeGreaterThan(1);
    expect(result.peerCounts.comparable).toBe(2);
  });
  it('uses complete provider taxonomy rather than directory placeholders and deduplicates issuers',()=>{
    const stocked = company('SELF');
    stocked.isin='INESELF';stocked.masterSector='NSE/BSE';stocked.masterIndustry='unknown';
    Object.assign(stocked.fundamentals,{providerSector:'Basic Materials',providerIndustry:'Specialty Chemicals'});
    const a={...company('A',30),isin:'INEA'}, b={...company('B',10),isin:'INEB'}, c={...company('C',15),isin:'INEC'};
    const duplicate={...a,symbol:'A.BO'}, wrong=company('WRONG',99);
    wrong.fundamentals.industry='Other Chemicals';
    expect(buildFinancialGrowth({stock:stocked,peers:[a,b,c,duplicate,wrong],asOf})).toMatchObject({rank:2,candidateCount:3});
  });
  it('does not score missing data as zero or manufacture a rank', () => {
    const stock = company('SELF');
    for (const key of Object.keys(stock.fundamentals.metricEvidence).slice(1)) delete stock.fundamentals[key];
    const growth = buildFinancialGrowth({ stock, peers: [company('A'), company('B'), company('C')], asOf });
    expect(growth).toMatchObject({ score: null, coverage: 25, rank: null });
    expect(growth.rows.find(r => r.id === 'eps').score).toBeNull();
  });
  it('requires same period and provenance for rank and refuses future observations', () => {
    const peer = company('C');
    for (const e of Object.values(peer.fundamentals.metricEvidence)) {
      e.period = '2025-03-31'; e.comparisonPeriod = '2022-03-31';
    }
    expect(buildFinancialGrowth({ stock: company('SELF'), peers: [company('A'), company('B'), peer], asOf }).rank).toBeNull();
    const stock = company('SELF');
    for (const e of Object.values(stock.fundamentals.metricEvidence)) e.retrievedAt = '2026-12-28T15:01:00Z';
    expect(buildFinancialGrowth({ stock, asOf }).score).toBeNull();
  });
  it('recovers verified quarterly profit and diluted EPS without claiming an annual CAGR',()=>{
    const stock={symbol:'NEW',found:true,fundamentals:{sector:'Basic Materials',industry:'Specialty Chemicals',
      reported_profit_yoy_pct:20,diluted_eps_yoy_pct:10,metricEvidence:{}}};
    for(const key of ['reported_profit_yoy_pct','diluted_eps_yoy_pct']) stock.fundamentals.metricEvidence[key]={
      period:'2026-09-30',publishedAt:'2026-10-28',source:'NSE filing',calculation:'Quarterly YoY'};
    const growth=buildFinancialGrowth({stock,asOf});
    expect(growth.rows.find(r=>r.id==='profit').primary).toMatchObject({value:20,verified:true});
    expect(growth.rows.find(r=>r.id==='eps').values.recent).toMatchObject({value:10,verified:true});
    expect(growth.rows.find(r=>r.id==='eps').values[3]).toBeNull();
  });
  it('uses lender growth measures without treating banking cash flow as industrial cash flow', () => {
    const stock = company('YESBANK');
    stock.fundamentals.sector = 'Financial Services';
    stock.fundamentals.industry = 'Banks - Regional';
    stock.fundamentals.nii_yoy_pct = 15;
    stock.fundamentals.metricEvidence.nii_yoy_pct = { period: '2026-09-30', publishedAt: '2026-10-18', source: 'NSE filing' };
    const growth = buildFinancialGrowth({ stock, asOf });
    expect(growth.rows.map(r => r.id)).toContain('nii');
    expect(growth.rows.map(r => r.id)).not.toContain('cfo');
    expect(growth.rows.find(r => r.id === 'nii').score).toBe(7);
  });
  it('rejects annual claims with incomplete fiscal endpoints and stale observations', () => {
    const stock = company('SELF');
    for (const e of Object.values(stock.fundamentals.metricEvidence)) e.comparisonPeriod = '2025-03-31';
    expect(buildFinancialGrowth({ stock, asOf }).coverage).toBe(0);
    expect(buildFinancialGrowth({ stock: company('SELF'), asOf: '2027-01-15' }).coverage).toBe(0);
  });
});
