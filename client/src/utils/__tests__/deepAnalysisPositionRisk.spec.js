import {describe,it,expect} from 'vitest';
import {buildPositionRisk} from '../deepAnalysisPositionRisk.js';
import {buildAnalysisAttention} from '../deepAnalysisAttention.js';
import {buildAnalysisSummary} from '../deepAnalysisSummary.js';

const stock={symbol:'SYNTHETIC',exchange:'NSE',isin:'TEST001',coverage:{basis:'TOTAL_RETURN',missingArchives:0},maxDrawdownPct:-35};
const holding={symbol:stock.symbol,exchange:stock.exchange,isin:stock.isin,quantity:100,averagePrice:80};
const availability={identified:true,issuer:false,restricted:false,quote:{price:100}};
const make=(cap=8,overrides={})=>({stock,holding,availability,portfolio:{totalValue:100000},
  plan:{position:{owned:true,shares:100,portfolioBaseInr:100000,maxSinglePct:cap,riskLabel:'Balanced'}},...overrides});
describe('personal exposure and downside',()=>{
  it.each([[7.99,'critical'],[10,'mixed'],[12.5,'mixed'],[12.51,'info']])('checks configurable limit %s',(cap,status)=>{
    expect(buildPositionRisk(make(cap)).status).toBe(status);
  });
  it('reports exact excess, current gain, hypothetical losses and historical scenario independently',()=>{
    const risk=buildPositionRisk(make());
    expect(risk).toMatchObject({status:'critical',weight:'10.00%',cap:'8.00%',excess:'2.00 percentage points',excessValue:'₹2,000.00',
      value:'₹10,000.00',pnl:{amount:'₹2,000.00',pct:'25.00%',status:'positive'},historical:{drawdown:'-35.00%',impact:'-₹3,500.00'}});
    expect(risk.scenarios.map(s=>s.loss)).toEqual(['-₹500.00','-₹1,000.00','-₹2,000.00','-₹3,000.00','-₹5,000.00']);
    expect(risk.scenarios.at(-1).remaining).toBe('₹5,000.00');
  });
  it('handles loss, no purchase cost, and missing quote without guessing',()=>{
    expect(buildPositionRisk(make(8,{holding:{...holding,averagePrice:120}})).pnl.status).toBe('weak');
    expect(buildPositionRisk(make(8,{holding:{...holding,averagePrice:null}})).pnl).toBeNull();
    const risk=buildPositionRisk(make(8,{availability:{...availability,quote:null}}));
    expect(risk).toMatchObject({status:'unknown',value:null,scenarios:[],historical:null,pnl:null});
  });
  it.each([{holding:null},{holding:{...holding,exchange:'BSE'}},{holding:{...holding,isin:'WRONG'}},
    {holding:{...holding,symbol:'OTHER'}},{portfolio:{totalValue:100000,identityConflicts:[stock.symbol]}},
    {availability:{...availability,inactive:true}},{plan:{isSampleData:true}}])('rejects unresolved ownership %j',override=>{
    expect(buildPositionRisk(make(8,override))).toBeNull();
  });
  it.each([{plan:null},{portfolio:{totalValue:0}},{portfolio:{totalValue:123}},
    {availability:{...availability,restricted:true}},{plan:{position:{owned:true,shares:10,portfolioBaseInr:100000,maxSinglePct:8}}}])('does not guess cap %j',override=>{
    expect(buildPositionRisk(make(8,override)).status).toBe('unknown');
  });
  it('suppresses all personal data and inferred critical status when hidden',()=>{
    const risk=buildPositionRisk(make(8,{hidden:true}));
    expect(risk).toEqual({status:'unknown',label:'Values hidden',hidden:true});
    expect(buildAnalysisAttention([],{positionRisk:risk}).counts.critical).toBe(0);
    expect(buildAnalysisAttention([],{positionRisk:risk}).observations).toEqual([]);
  });
  it('adds exposure as a separate priority while preserving company rating',()=>{
    const args=make();
    const summary=buildAnalysisSummary({...args,plan:{...args.plan,action:{title:'Example'},overallRating:{score:80,label:'Good'}}});
    expect(summary.hero.status).toBe('positive');
    const attention=buildAnalysisAttention(summary.rows,{positionRisk:summary.positionRisk});
    expect(attention.observations[0]).toMatchObject({status:'critical',target:'portfolio-risk'});
    expect(attention.counts.critical).toBe(1);
  });
});
