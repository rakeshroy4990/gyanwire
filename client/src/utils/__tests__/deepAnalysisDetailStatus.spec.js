import {describe,it,expect} from 'vitest';
import {checkStatus,directionStatus,relativeMultiple,drawdownStatus,volatilityStatus,recentDrawdown,peerRankSummary} from '../deepAnalysisDetailStatus.js';
describe('detail evidence display',()=>{
  it.each([[80,'positive'],[50,'mixed'],[44,'weak'],[null,'unknown']])('uses existing score band %s',(score,status)=>{
    expect(checkStatus({score,hasData:true,status:'ok'})).toBe(status);
  });
  it.each(['missing','stale','failed','loading'])('ignores prior score when %s',status=>expect(checkStatus({score:90,status})).toBe('unknown'));
  it('does not call an unscored favourable-sounding observation a strong rating',()=>expect(checkStatus({signal:'Positive',hasData:true,status:'ok'})).toBe('unknown'));
  it.each([[null,'unknown'],[-1,'weak'],[0,'info'],[1,'positive']])('observed direction %s',(value,status)=>expect(directionStatus(value)).toBe(status));
  it('labels valuation relative to its benchmark without equating discount with quality',()=>{
    expect(relativeMultiple({current:1,median:2})).toEqual({status:'info',label:'Discount',delta:-50});
    expect(relativeMultiple({current:1.5,median:1})).toEqual({status:'weak',label:'Premium',delta:50});
    expect(relativeMultiple({current:1,median:1})).toMatchObject({label:'Near benchmark'});
    expect(relativeMultiple({current:-1,median:1})).toBeNull();
  });
  it('uses risk thresholds consistently and refuses invalid values',()=>{
    expect(drawdownStatus(-50)).toBe('critical');expect(drawdownStatus(-30)).toBe('weak');
    expect(drawdownStatus(-15)).toBe('mixed');expect(drawdownStatus(-101)).toBe('unknown');
    expect(volatilityStatus(36)).toBe('weak');expect(volatilityStatus(27)).toBe('mixed');expect(volatilityStatus(-1)).toBe('unknown');
  });
  const stock={coverage:{basis:'TOTAL_RETURN',missingArchives:0},provenance:{origin:'VERIFIED_MARKET'},
    marketSession:{latestCompletedSession:'2026-12-29'},recentSeries:[
      {trade_date:'2026-12-29',tr_adj_close:80},{trade_date:'2026-12-28',tr_adj_close:100},{trade_date:'2026-12-30',tr_adj_close:200}
    ]};
  it('computes current sample drawdown on completed adjusted observations only',()=>{
    expect(recentDrawdown(stock)).toMatchObject({value:expect.closeTo(-20,5),start:'2026-12-28',end:'2026-12-29',sessions:2});
    expect(recentDrawdown({...stock,coverage:{basis:'TOTAL_RETURN',missingArchives:1}})).toBeNull();
    expect(recentDrawdown({...stock,recentSeries:[...stock.recentSeries,{trade_date:'2026-12-29',tr_adj_close:90}]})).toBeNull();
  });
  it('ranks only a valid common panel and supplies ties and individual metric ranks',()=>{
    const metric=(score)=>({id:'roe',label:'ROE',score,period:'2026-09-30'});
    const check={score:75,comparisonRows:[{current:true,currentScore:75,metrics:[metric(80)]},
      ...[70,75,90].map((score,i)=>({peerScore:score,currentScore:75,sharedMetrics:1,metrics:[metric([90,70,80][i])]}))]};
    expect(peerRankSummary(check)).toMatchObject({rank:2,total:4,tied:true,top:50,status:'mixed',metrics:[{label:'ROE',rank:2,total:4}]});
    expect(peerRankSummary({...check,score:null})).toBeNull();expect(peerRankSummary({...check,provisional:true})).toBeNull();
    expect(peerRankSummary({...check,comparisonRows:check.comparisonRows.slice(0,3)})).toBeNull();
    expect(peerRankSummary({...check,comparisonRows:check.comparisonRows.map((r,i)=>i===2?{...r,metrics:[{...metric(80),id:'roa'}]}:r)})).toBeNull();
  });
});
