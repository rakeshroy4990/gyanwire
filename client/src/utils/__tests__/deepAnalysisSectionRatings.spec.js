import { describe, expect, it } from 'vitest';
import { dividendYieldRating, outlookRating, summarySectionRating, trailingDividendYield } from '../deepAnalysisSectionRatings.js';
import { buildAnalysisSummary } from '../deepAnalysisSummary.js';
import { analysisFixture } from '../../../../e2e/fixtures/deepAnalysisBaseline.js';
import { analysisAvailability } from '../deepAnalysisAvailability.js';

describe('display-only section ratings',()=>{
  it.each([[-30,0],[-10,25],[0,50],[10,75],[30,100]])('rates projected change %s without representing certainty', (pct,score)=>{
    const view={symbol:'ABC',status:'ready',risePct:pct,dateBasis:'consensus'};
    expect(outlookRating(view)).toMatchObject({score,provisional:true,status:'forecast'});
  });
  it('does not rate missing or extreme forecast, but rates a usable trend separately',()=>{
    const trend={symbol:'ABC',status:'unavailable',historical:{symbol:'ABC',trend:{pct:8,currentPrice:100,projectedPrice:108}}};
    expect(outlookRating(trend)).toMatchObject({score:70,provisional:true});
    expect(outlookRating({...trend,historical:{...trend.historical,trendSuppressed:true}})).toBeNull();
    expect(outlookRating({status:'unavailable',symbol:'ABC'})).toBeNull();
  });
  it.each([[0,0],[0.5,25],[1,45],[2,65],[4,85]])('retains established dividend yield bands for %s%%',(yieldPct,score)=>{
    expect(dividendYieldRating(yieldPct)).toMatchObject({score,provisional:false});
    expect(dividendYieldRating(yieldPct,true)).toMatchObject({score,provisional:true});
  });
  it('does not turn unknown payouts into zero or score a stale quote',()=>{
    const q={status:'ready',data:{dividendPerShare:0,dividendBasis:'TRAILING_365_DAY_EVENTS'}};
    expect(trailingDividendYield(q,100)).toBe(0);
    expect(trailingDividendYield({...q,data:{...q.data,dividendPerShare:undefined}},100)).toBeNull();
    expect(trailingDividendYield({...q,data:{...q.data,fromCache:true}},100)).toBeNull();
    expect(trailingDividendYield({...q,status:'error'},100)).toBeNull();
    expect(trailingDividendYield(q,null)).toBeNull();
    expect(dividendYieldRating(null)).toBeNull();
  });
  it('exposes limited peer quality but does not manufacture a peer rank',()=>{
    expect(summarySectionRating({id:'standing',state:'partial',provisional:true,comparison:{researchComparable:true,comparisonRows:[{current:true,currentScore:70}]}}))
      .toMatchObject({score:70,provisional:true});
    expect(summarySectionRating({id:'standing',state:'loading',score:90})).toBeNull();
  });
  it('preserves original forecast and dividend metrics and overall score independently',()=>{
    const stock=analysisFixture('complete');
    const availability={...analysisAvailability(stock),quote:{price:100}};
    const plan={actionAdviceBlocked:true,action:{},overallRating:{score:72,label:'Strong'}};
    const forecast={symbol:stock.symbol,status:'ready',risePct:10,dateBasis:'consensus'};
    const dividend={status:'ready',data:{providerSymbol:stock.symbol+'.NS',dividendPerShare:2,dividendBasis:'TRAILING_365_DAY_EVENTS'}};
    const result=buildAnalysisSummary({stock,availability,plan,forecast,dividend,growth:{score:6.3,rank:2,ranking:[{}, {}, {}, {}],rows:[]}});
    expect(result.hero.label).toContain('72/100');
    expect(result.rows.find(r=>r.id==='outlook')).toMatchObject({label:'+10.0%',sectionRating:{score:75,provisional:true}});
    expect(result.rows.find(r=>r.id==='dividend')).toMatchObject({label:'₹2.00/share',sectionRating:{score:65}});
    expect(result.rows.find(r=>r.id==='growth')).toMatchObject({sectionRating:{score:63},sectionRank:'#2 of 4 comparable growth companies'});
    expect(plan.overallRating.score).toBe(72);
  });
});
