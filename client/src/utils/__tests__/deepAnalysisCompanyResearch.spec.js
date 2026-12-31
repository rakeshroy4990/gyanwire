import { describe,it,expect } from 'vitest';
import { buildCompanyResearch,currentCompanyObservation } from '../deepAnalysisCompanyResearch.js';
import { buildAnalysisSummary } from '../deepAnalysisSummary.js';
import { analysisAvailability } from '../deepAnalysisAvailability.js';
const cutoff='2026-12-29T10:00:00Z';
const provider={source:'YAHOO_LIVE_FUNDAMENTALS',period:'2026-09-30',retrievedAt:'2026-12-28T10:00:00Z'};
const sample=(facts,evidence={})=>({found:true,symbol:'FIX',exchange:'BSE',listingId:7,isin:'INE123A01012',issuerSymbol:'FIX.BO',
  marketSession:{asOf:cutoff},fundamentals:{...facts,source:provider.source,metricEvidence:Object.fromEntries(Object.keys(facts).map(k=>[k,evidence[k]||provider]))}});
describe('independent company research',()=>{
  it('recovers profitability and multiples for unknown business types with no effect on ratings',()=>{
    const stock=sample({roe_pct:13,opm_pct:14,pe:25,pb:2});
    const plan={businessType:'unknown',actionAdviceBlocked:true,action:{},ratingSections:[]};
    const result=buildAnalysisSummary({stock,availability:analysisAvailability(stock),plan});
    expect(result.rows.find(r=>r.id==='finance')).toMatchObject({state:'partial',label:'ROE · 55/100',provisional:true,reason:expect.stringContaining('13%')});
    expect(result.rows.find(r=>r.id==='value')).toMatchObject({state:'partial',label:'Multiple observed'});
    expect(result.hero.blocked).toBe(true);
    expect(result.hero.label).toBe('Evidence needed');
    expect(plan.ratingSections).toEqual([]);
  });
  it('does not treat an absence of sector-specific ratios as a weak company score',()=>{
    const stock=sample({roe_pct:-4,profit_margin_pct:0});
    expect(buildCompanyResearch(stock,'bank').finance.map(c=>c.signal)).toEqual(['Negative','Zero']);
    expect(buildCompanyResearch(stock,'bank').finance.every(c=>c.score===null)).toBe(true);
  });
  it('does not apply industrial debt/liquidity signals to banks or funds',()=>{
    const stock=sample({debt_to_equity:5,current_ratio:.4,roe_pct:8,pe:20,pb:2});
    expect(buildCompanyResearch(stock,'bank').finance.map(c=>c.title)).toEqual(['Return on equity']);
    expect(buildCompanyResearch(stock,'fund_or_trust')).toEqual({finance:[],value:[]});
    expect(buildCompanyResearch(stock,'bank').value.map(c=>c.title)).toEqual(['P/B']);
    expect(buildCompanyResearch(stock,'insurer').value[0].plainMeaning).toContain('P/EV remains');
  });
  it('distinguishes losses, zero book value, and forward multiples',()=>{
    const stock=sample({eps_ttm:-2,pe:15,forward_pe:10,pb:0,bookValue:-1});
    expect(buildCompanyResearch(stock,'general').value.map(c=>c.headlineValue)).toEqual(['P/E not meaningful','P/B not meaningful']);
    const profitable=sample({eps_ttm:2,trailing_pe:12,forward_pe:9,pe:19});
    expect(buildCompanyResearch(profitable,'general').value.map(c=>c.title)).toEqual(['Trailing P/E','Forward P/E']);
  });
  it('does not let reported annual losses override a positive trailing multiple when trailing EPS is absent',()=>{
    const stock=sample({net_income:-5,trailing_pe:12});
    expect(buildCompanyResearch(stock,'general').value.map(c=>c.title)).toEqual(['Trailing P/E']);
  });
  it('does not expose company research in a sample plan',()=>{
    const stock=sample({roe_pct:13,pe:25});
    const plan={businessType:'unknown',isSampleData:true,actionAdviceBlocked:true,action:{},ratingSections:[]};
    const result=buildAnalysisSummary({stock,availability:analysisAvailability(stock),plan});
    expect(result.rows.flatMap(r=>r.checks||[]).some(c=>c.evidenceBasis==='company_research')).toBe(false);
  });
  it.each([
    {...provider,period:'2025-09-30'}, {...provider,retrievedAt:'2026-12-01T10:00:00Z'},
    {...provider,retrievedAt:'2026-12-30T10:00:00Z'}, {...provider,publishedAt:'2026-12-30'},
    {...provider,period:'2026-12-31'}, {...provider,source:'Unknown'}
  ])('refuses stale, future or unsupported evidence %j',e=>{
    expect(currentCompanyObservation(sample({roe_pct:10},{roe_pct:e}),'roe_pct')).toBeNull();
  });
  it('accepts a dated annual ratio within its own window and rejects missing identity',()=>{
    const stock=sample({annual_roe_pct:10},{annual_roe_pct:{...provider,period:'2026-03-31',basis:'annual_statement'}});
    expect(buildCompanyResearch(stock,'general').finance[0].period).toBe('2026-03-31');
    stock.research={issuerResolved:false};
    expect(buildCompanyResearch(stock,'general').finance).toEqual([]);
  });
  it('does not borrow global dates for individual missing evidence',()=>{
    const stock=sample({roe_pct:10});stock.fundamentals.metricEvidence={};
    expect(currentCompanyObservation(stock,'roe_pct')).toBeNull();
  });
});

it('shows fresh period-less market multiples as unscored context, not company scores',()=>{
  const e={source:provider.source,retrievedAt:provider.retrievedAt};
  const s=sample({pb:2,roe_pct:12,pe:20},{pb:e,roe_pct:e,pe:e});
  expect(currentCompanyObservation(s,'pb')).toBeNull();
  const research=buildCompanyResearch(s,'insurer');
  expect(research.finance).toEqual([]);
  expect(research.value.map(c=>c.title)).toEqual(['P/B']);
  expect(research.value[0]).toMatchObject({score:null,period:null,plainMeaning:expect.stringContaining('reporting period not supplied')});
  expect(buildCompanyResearch(s,'general').value.map(c=>c.title)).toEqual(['Provider P/E','P/B']);
  s.fundamentals.metricEvidence.pb={...e,retrievedAt:'2026-12-01T10:00:00Z'};
  expect(buildCompanyResearch(s,'insurer').value).toEqual([]);
});

it('shows alternate insurer metric aliases as dated research only',()=>{
  expect(buildCompanyResearch(sample({vnb_margin:15,persistency:88,solvency:1.8}),'insurer').finance.map(c=>c.headlineValue)).toEqual(['15%','88%','1.8x']);
});
