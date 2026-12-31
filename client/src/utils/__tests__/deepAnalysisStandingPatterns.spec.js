import {describe,it,expect} from 'vitest';
import {buildAnalysisSummary} from '../deepAnalysisSummary.js';
import {analysisAvailability} from '../deepAnalysisAvailability.js';
import {limitedStanding} from '../deepAnalysisLimitedResearch.js';
import {buildPeerUniverse} from '../deepAnalysisPeerUniverse.js';
const day='2026-12-30T14:00:00Z', evidence={source:'YAHOO_LIVE_FUNDAMENTALS',period:'2026-09-30',retrievedAt:'2026-12-30T10:00:00Z'};
const company=(symbol,facts={},extra={})=>({symbol,found:true,isin:'ISIN'+symbol,marketSession:{asOf:day},fundamentals:{sector:'Basic Materials',industry:'Specialty Chemicals',...facts,metricEvidence:Object.fromEntries(Object.keys(facts).map(k=>[k,evidence]))},...extra});
const self=company('SELF',{roe_pct:26,roce_pct:25,pb:4});
const plan={businessType:'general',actionAdviceBlocked:true,action:{},ratingSections:[],overallRating:{score:null}};
const row=(stock,peers=[],peerState='ready')=>buildAnalysisSummary({stock,availability:analysisAvailability(stock),plan,peerStocks:peers,peerState}).rows.find(r=>r.id==='standing');
describe('peer standing patterns across industries',()=>{
  it('shows individual observations instead of an empty rank for zero direct peers',()=>{
    const result=row(self);
    expect(result).toMatchObject({label:'No direct peers found',status:'unknown',actionLabel:'View company metrics'});
    expect(result.reason).toContain('ROE 26%');
    expect(result.comparison.peerUniverse.rows[0].metrics.pb.value).toBe(4);
  });
  it('uses a direct head-to-head comparison rather than a one-peer rank',()=>{
    const result=row(self,[company('OTHER',{roe_pct:12,roce_pct:10})]);
    expect(result).toMatchObject({label:'Ahead of OTHER',provisional:true,status:'info',comparison:{peerCount:1,sharedPanelSize:2}});
    expect(result.reason).toContain('1 of 1 identified peers compared');
    expect(result.comparison.statusLabel).toContain('Too few peers for an industry rank');
    expect(result.score).toBeUndefined();
  });
  it('reports a research-only sample for three or more peers, not a verified trade score',()=>{
    const result=row(self,[company('A',{roe_pct:14,roce_pct:14}),company('B',{roe_pct:21,roce_pct:20}),company('C',{roe_pct:16,roce_pct:13})]);
    expect(result).toMatchObject({status:'info',provisional:true,comparison:{peerCount:3,sharedPanelSize:2}});
    expect(result.label).toContain('Research rank');
    expect(result.comparison.switchDecision).toBeUndefined();
  });
  it('retains discovered membership when peer metrics are absent or have no shared reporting period',()=>{
    expect(row(self,[company('A',{}, {referenceOnly:true})])).toMatchObject({label:'Peer metrics pending or missing',status:'unknown'});
    const p=company('A',{roe_pct:12});
    p.fundamentals.metricEvidence.roe_pct={...evidence,period:'2026-06-30'};
    expect(row(self,[p])).toMatchObject({label:'No shared evidence',status:'unknown'});
  });
  it('rejects different industries, duplicates, stale rows and unavailable issuers',()=>{
    const p=company('A',{roe_pct:14});
    const wrong=company('B',{roe_pct:15});wrong.fundamentals.industry='Steel';
    expect(limitedStanding(self,[p,{...p,symbol:'BSE-A'},wrong,company('BAD',{roe_pct:18},{found:false})],'general',day).comparison.peerCount).toBe(1);
  });
  it('uses appropriate insurer metrics and display-only market snapshots without a fiscal date',()=>{
    const insurer=company('INS',{roe_pct:15,solvency_ratio:1.9,pb:2,trailing_pe:30});
    insurer.fundamentals.sector='Financial Services';insurer.fundamentals.industry='Insurance - Life';
    insurer.fundamentals.metricEvidence.pb={source:evidence.source,retrievedAt:evidence.retrievedAt};
    const universe=buildPeerUniverse(insurer,[],day);
    expect(universe.rows[0].metrics.solvency_ratio.value).toBe(1.9);
    expect(universe.rows[0].metrics.pb).toMatchObject({value:2,period:null});
    expect(universe.rows[0].metrics.trailing_pe).toBeUndefined();
  });
  it('distinguishes failed lookup and missing industry from no peers',()=>{
    expect(row(self,[],'failed').label).toBe('Request failed');
    const s=company('MISSING',{roe_pct:20});s.fundamentals.industry='Unknown';
    expect(row(s).label).toBe('Industry not identified');
  });
});
