import { describe, it, expect } from 'vitest';
import { buildPeerUniverse } from '../deepAnalysisPeerUniverse.js';
import { rankStanding } from '../deepAnalysisStanding.js';

const date='2026-12-30T12:00:00Z';
const classification={industryCode:'IN010102002',group:'Fertilizers & Agrochemicals',industry:'Pesticides & Agrochemicals',sourceUrl:'https://example.com/classification'};
const company=(symbol,isin,extra={})=>({symbol,isin,found:true,exchange:'NSE',peerClassification:classification,...extra});
const selected=company('SHARDACROP','INE221J01015');
describe('industry universe, independent of comparable metrics',()=>{
  it('retains all six screenshot peers plus RALLIS with no financial data, dedupes venues, rejects wrong industry and inactive peers',()=>{
    const symbols=['UPL','PIIND','SUMICHEM','NACLIND','IPL','HERANBA','RALLIS'];
    const peers=symbols.map((s,i)=>company(s,'ISIN'+i,{referenceOnly:true}));
    const duplicate=company('UPL-BSE','ISIN0',{exchange:'BSE'});
    const wrong=company('FERTILIZER','FERT',{peerClassification:{...classification,industryCode:'IN010102001'}});
    const inactive=company('DELISTED','DEL',{status:'DELISTED'});
    const result=buildPeerUniverse(selected,[...peers,duplicate,wrong,inactive,selected],date);
    expect(result.directCount).toBe(7);
    expect(result.availableCount).toBe(0);
    expect(result.rows.map(r=>r.symbol)).toEqual(['SHARDACROP',...symbols.sort()]);
    expect(rankStanding({stock:selected,peers,asOfToday:date}).score).toBeNull();
  });
  it('keeps the imported industry over conflicting provider labels and never treats stale or missing figures as zero',()=>{
    const f={providerSector:'Technology',providerIndustry:'Software',sector:'Technology',industry:'Software',
      trailing_pe:20,metricEvidence:{trailing_pe:{source:'YAHOO_LIVE_FUNDAMENTALS',period:'2026-09-30',retrievedAt:'2026-12-30T10:00:00Z'}}};
    const current=company('UPL','UPL',{fundamentals:f});
    const stale=company('STALE','STALE',{fundamentals:{...f,metricEvidence:{trailing_pe:{...f.metricEvidence.trailing_pe,retrievedAt:'2026-12-01T10:00:00Z'}}}});
    const result=buildPeerUniverse(selected,[current,stale],date);
    expect(result.directCount).toBe(2);
    expect(result.availableCount).toBe(1);
    expect(result.rows.find(r=>r.symbol==='UPL').metrics.trailing_pe.value).toBe(20);
    expect(result.rows.find(r=>r.symbol==='STALE').metrics).toEqual({});
  });
  it('works for arbitrary classifications and keeps related issuers separate',()=>{
    const cls={group:'Financial infrastructure',industry:'Registrar & transfer agency',sourceUrl:'https://example.com'};
    const self=company('A','A',{peerClassification:cls});
    const related=company('B','B',{peerClassification:{...cls,industry:'Securities depository'},relatedPeer:true});
    const direct=company('C','C',{peerClassification:cls});
    expect(buildPeerUniverse(self,[related,direct],date)).toMatchObject({directCount:1,relatedCount:1});
  });
});

it('ranks every imported industry member that shares the same valid panel, not only three',()=>{
  const facts={source:'TEST_FIXTURE',as_of_date:'2026-09-30',revenue_yoy_pct:12,ebitda_margin_pct:20,roce_pct:15,debt_to_equity:.1,interest_coverage:10};
  const stock={...selected,fundamentals:facts};
  const peers=Array.from({length:6},(_,i)=>company('P'+i,'ID'+i,{fundamentals:{...facts,revenue_yoy_pct:i+10}}));
  const ranked=rankStanding({stock,peers,asOfToday:date});
  expect(ranked.peerCount).toBe(6);
  expect(ranked.comparisonRows).toHaveLength(7);
  expect(ranked.score).not.toBeNull();
});

it('keeps benchmark and unverified candidates visible without contaminating a direct rank',()=>{
  const facts={source:'TEST_FIXTURE',as_of_date:'2026-09-30',revenue_yoy_pct:12,ebitda_margin_pct:20,roce_pct:15,debt_to_equity:.1,interest_coverage:10};
  const stock={...selected,fundamentals:facts};
  const direct=Array.from({length:3},(_,i)=>company('D'+i,'D'+i,{fundamentals:facts}));
  const other=company('RELATED','RELATED',{fundamentals:facts,relatedPeer:true,benchmarkPeer:true,benchmarkSourceUrl:'https://example.com/benchmark',peerClassification:{...classification,industryCode:'IN070101001'}});
  const candidate=company('CANDIDATE','CANDIDATE',{fundamentals:facts,relatedPeer:true,candidatePeer:true,peerClassification:undefined});
  const rejected=company('UNVERIFIED','UNVERIFIED',{relatedPeer:true,benchmarkPeer:true,peerClassification:undefined});
  const peers=[...direct,other,candidate,rejected];
  const universe=buildPeerUniverse(stock,peers,date);
  expect(universe).toMatchObject({directCount:3,relatedCount:1,candidateCount:1});
  expect(universe.rows.map(r=>r.symbol)).toEqual(['SHARDACROP','D0','D1','D2','CANDIDATE','RELATED']);
  expect(rankStanding({stock,peers,asOfToday:date}).peerCount).toBe(3);
});
