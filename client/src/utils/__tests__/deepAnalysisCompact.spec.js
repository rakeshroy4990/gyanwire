import { expect, it } from 'vitest';
import { analysisFixture, baselineAsOf } from '../../../../e2e/fixtures/deepAnalysisBaseline.js';
import { analysisAvailability } from '../deepAnalysisAvailability.js';
import { buildFinancialGrowth } from '../deepAnalysisGrowth.js';

it.each(['partial','empty','inactive'])('03 keeps financial evidence for %s without price advice', kind => {
  const stock = analysisFixture(kind);
  expect(analysisAvailability(stock).restricted).toBe(true);
  expect(buildFinancialGrowth({stock,asOf:baselineAsOf}).count).toBeGreaterThan(0);
});
it('03 rejects ambiguous identity and mismatched venues',()=>{
  const stock=analysisFixture('empty');
  expect(analysisAvailability(stock,{exchange:'BSE'}).identified).toBe(false);
  expect(buildFinancialGrowth({stock:{...stock,issuerSymbol:null}})).toBeNull();
  expect(analysisAvailability(analysisFixture('ambiguous')).identified).toBe(false);
});
it('03 keeps restored verified history separate from the archive',()=>{
  expect(analysisAvailability({...analysisFixture(),exchangeSnapshot:analysisFixture('partial')}).restricted).toBe(false);
});

import { buildAnalysisSummary, growthBand } from '../deepAnalysisSummary.js';
const stock = analysisFixture();
const fixture = {stock,availability:analysisAvailability(stock)};
it.each([[0,'Weak'],[4,'Moderate'],[6,'Healthy'],[8,'Strong'],[null,'Insufficient data']])('04 financial growth band %s',(score,label)=>expect(growthBand(score)).toBe(label));
it.each([[0,'Weak'],[44,'Weak'],[45,'Mixed'],[67,'Mixed'],[68,'Strong']])('04 keeps section score %s independent of growth',(score,label)=>{
  const {rows}=buildAnalysisSummary({...fixture,plan:{actionAdviceBlocked:true,action:{},ratingSections:[{id:'finance',score,checks:[{id:'test',score,title:'Test'}]}]}});
  expect(rows.find(r=>r.id==='finance').label).toContain(label);
  expect(rows[0].label).toBe('Unavailable');
});
it('04 market checks are not company coverage, stale figures are excluded and zero dividend is valid',()=>{
  const result=buildAnalysisSummary({...fixture,dividend:{data:{dividendPerShare:0}},plan:{actionAdviceBlocked:true,
    researchRating:{marketChecks:5,score:48,label:'Market research'},ratingSections:[{id:'finance',checks:[{status:'stale',score:70}]}]}});
  expect(result.hero.reason).toContain('5 market checks');
  expect(result.rows[1].state).toBe('missing');
  expect(result.rows.at(-1).label).toContain('0.00');
});

it.each(['finance','value'])('shows dated provider observations for %s without promoting them to a score',id=>{
  const check={id:'example',title:'Multiple',status:'missing',hasData:true,evidenceBasis:'provider_observation',
    headlineValue:'P/E 12.34x',score:null,asOf:'2026-12-01'};
  const plan={actionAdviceBlocked:true,action:{},ratingSections:[{id,checks:[check],score:null}]};
  const view=()=>buildAnalysisSummary({...fixture,plan});
  const row=()=>view().rows.find(r=>r.id===id);
  expect(row()).toMatchObject({label:id==='value'?'Multiple observed':'Financial evidence',state:'partial',asOf:check.asOf,evidenceIds:['example']});
  expect(row().reason).toContain('P/E 12.34x');
  expect(view().hero.blocked).toBe(true);
  expect(plan.ratingSections[0].score).toBeNull();
  check.status='stale';
  expect(row().state).toBe('missing');
  check.status='missing';
  check.hasData=false;
  expect(row().state).toBe('missing');
});
