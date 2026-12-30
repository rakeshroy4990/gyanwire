import {describe,it,expect} from 'vitest';
import {analysisStatus,ratingStatus,relativeRankStatus,peerStandingStatus,STATUS_LABELS} from '../deepAnalysisStatus.js';

describe('analysis presentation severity',()=>{
  it.each([[0,'weak'],[44.99,'weak'],[45,'mixed'],[67.99,'mixed'],[68,'positive'],[100,'positive'],
    [null,'unknown'],['','unknown'],['  ','unknown'],[NaN,'unknown'],[Infinity,'unknown'],[-1,'unknown'],[101,'unknown']])('100-point boundary %s', (score,expected)=>expect(ratingStatus(score)).toBe(expected));
  it.each([[0,'weak'],[3.99,'weak'],[4,'mixed'],[5.99,'mixed'],[6,'positive'],[8,'positive'],[10,'positive'],[11,'unknown']])('growth boundary %s',(score,expected)=>expect(ratingStatus(score,10)).toBe(expected));
  it.each(['missing','unsupported','failed','loading','stale'])('missing evidence %s overrides prior colours',state=>expect(analysisStatus({state,score:90,tone:'good',critical:true})).toBe('unknown'));
  it('distinguishes provisional evidence from unscored partial evidence',()=>{
    expect(analysisStatus({state:'partial',tone:'good'})).toBe('unknown');
    expect(analysisStatus({state:'partial',tone:'good',provisional:true})).toBe('positive');
    expect(analysisStatus({id:'growth',state:'ready',score:6.3,provisional:true})).toBe('positive');
  });
  it('reserves red for explicit verified critical risks',()=>{
    expect(analysisStatus({state:'ready',score:0})).toBe('weak');
    expect(analysisStatus({state:'ready',score:90,critical:true})).toBe('critical');
    expect(analysisStatus({state:'ready',score:90,critical:true,provisional:true})).toBe('positive');
  });
  it('uses distinct forecast and information colours without implying quality',()=>{
    expect(analysisStatus({id:'outlook',state:'ready'})).toBe('forecast');
    expect(analysisStatus({id:'outlook',state:'partial'})).toBe('unknown');
    expect(analysisStatus({id:'dividend',state:'ready'})).toBe('info');
    expect(analysisStatus({id:'standing',state:'loading',tone:'good'})).toBe('unknown');
    expect(Object.keys(STATUS_LABELS)).toHaveLength(7);
  });
});

describe('relative peer standing',()=>{
  const base={score:79,peerCount:3,rankEligible:true,status:'ok'};
  it.each([[1,'positive'],[2,'mixed'],[3,'weak'],[4,'weak']])('rank %s in a four-company sample',(rank,expected)=>{
    const comparison={...base,rankPosition:rank};
    expect(peerStandingStatus(comparison)).toBe(expected);
    expect(analysisStatus({id:'standing',state:'ready',score:79,comparison})).toBe(expected);
    expect(ratingStatus(comparison.score)).toBe('positive');
  });
  it.each([[0,4],[5,4],[1,3],[1.5,4],[null,4],[1,NaN]])('rejects invalid rank %s of %s',(rank,total)=>expect(relativeRankStatus(rank,total)).toBe('unknown'));
  it('does not promote an unavailable or unverified rank',()=>{
    const comparison={...base,rankPosition:1};
    for(const change of [{rankEligible:false},{provisional:true},{status:'stale'},{score:null},{rankPosition:null}]) {
      expect(peerStandingStatus({...comparison,...change})).toBe('unknown');
    }
    expect(analysisStatus({id:'standing',state:'loading',score:79,comparison})).toBe('unknown');
  });
});
