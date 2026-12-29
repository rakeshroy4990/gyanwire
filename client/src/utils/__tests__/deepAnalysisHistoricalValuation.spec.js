import {describe,it,expect} from 'vitest';
import {historicalValuation} from '../deepAnalysisHistoricalValuation.js';
import {buildAnalysisSummary} from '../deepAnalysisSummary.js';
import {analysisAvailability} from '../deepAnalysisAvailability.js';
import {buildResearchVerdicts} from '../deepAnalysisResearchVerdicts.js';
const source='YAHOO_LIVE_FUNDAMENTALS',identity='INE123A01012:FIX';
const cutoff='2026-12-29T10:00:00Z';
const e={source,period:'2026-09-30',retrievedAt:'2026-12-28T10:00:00Z'};
function row(month,value=20,change={}) {
 const d=month+'-15';
 return {identity,source,metric:'trailing_pe',value,month,period:month+'-01',observedAt:d+'T08:00:00Z',...change};
}
function fixture(rows=[],facts={trailing_pe:15}) {
 return {found:true,isin:'INE123A01012',issuerSymbol:'FIX',symbol:'FIX',marketSession:{asOf:cutoff},
 fundamentals:{...facts,sector:'Basic Materials',industry:'Specialty Chemicals',metricEvidence:Object.fromEntries(Object.keys(facts).map(k=>[k,e]))},
 valuationHistory:{identity,source,basis:'observed_monthly_provider_multiples',observations:rows}};
}
const six=['2026-06','2026-07','2026-08','2026-09','2026-10','2026-11'].map(m=>row(m));
describe('own recorded valuation comparison',()=>{
 it('scores only genuine six-month history using a median and actual observation range',()=>{
   const r=historicalValuation(fixture(six),'general');
   expect(r).toMatchObject({count:6,label:'Below own median · 86/100',provisional:true,state:'ready',reason:'15x vs 20x median · 6 months'});
   expect(r.checks[0].plainMeaning).toContain('2026-06 to 2026-11');
   expect(buildResearchVerdicts(fixture(six),'general',[]).value.label).toBe(r.label);
 });
 it('keeps the existing valuation rating while exposing the separately observed history without duplication',()=>{
   const s=fixture(six);
   const plan={businessType:'general',actionAdviceBlocked:true,action:{},ratingSections:[{id:'value',score:52,checks:[]}]};
   const summary=()=>buildAnalysisSummary({stock:s,availability:analysisAvailability(s),plan}).rows.find(r=>r.id==='value');
   expect(summary().label).toBe('Mixed · 52/100');
   expect(summary().checks.filter(c=>c.id==='research_history_trailing_pe')).toHaveLength(1);
   plan.ratingSections=[];
   expect(summary().label).toBe('Below own median · 86/100');
   expect(summary().checks.filter(c=>c.id==='research_history_trailing_pe')).toHaveLength(1);
 });
 it('shows collection progress instead of inventing prior months',()=>{
   const r=historicalValuation(fixture(six.slice(0,5)),'general');
   expect(r.count).toBe(5);expect(r.state).toBeUndefined();expect(r.checks[0].score).toBeNull();
   expect(buildResearchVerdicts(fixture(six.slice(0,5)),'general',[]).value).toBeNull();
 });
 it('ignores duplicate months and excludes current month, future rows, mismatched issuer/source/metric and malformed dates',()=>{
   const r=historicalValuation(fixture([...six.slice(0,4),row('2026-07'),row('2026-12'),row('2027-01'),
    row('2026-10',20,{identity:'OTHER'}),row('2026-11',20,{source:'OTHER'}),row('2026-10',20,{metric:'pb'}),
    row('2026-11',20,{period:'2026-02-30'})]),'general');
   expect(r.count).toBe(4);expect(r.state).toBeUndefined();
 });
 it('rejects ambiguous P/E and a known trailing loss',()=>{
   expect(historicalValuation(fixture(six,{pe:15}),'general')).toBeNull();
   expect(historicalValuation(fixture(six,{trailing_pe:15,eps_ttm:-1}),'general')).toBeNull();
 });
 it('does not use operating P/E for banks or unknown models',()=>{
   expect(historicalValuation(fixture(six),'bank')).toBeNull();
   expect(historicalValuation(fixture(six),'unknown')).toBeNull();
   const pb=six.map(r=>({...r,metric:'pb',value:2}));
   expect(historicalValuation(fixture(pb,{pb:3}),'bank').label).toBe('Above own median · 28/100');
 });
 it('does not mix historical identities even if the listing symbol is similar',()=>{
   const s=fixture(six);s.issuerSymbol='FIX.BO';
   expect(historicalValuation(s,'general')).toBeNull();
 });
});
