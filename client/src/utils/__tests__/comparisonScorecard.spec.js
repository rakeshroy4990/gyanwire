import {expect,it} from 'vitest';
import {comparisonScorecard} from '../comparisonScorecard.js';

const stock={symbol:'ALPHA',exchange:'NSE',found:true,sector:'Industrials',isin:'TEST',coverage:{basis:'TOTAL_RETURN',missingArchives:0},trading_days:250,start_date:'2025-12-01',end_date:'2026-12-29',maxDrawdownPct:-55};
const section=(id,score,provisional=false)=>({id,score,provisional,checks:[{id:'test_'+id,title:'Evidence',score,status:'ok',hasData:true}]});
const row=(overrides={})=>({symbol:'ALPHA',stock,held:true,holding:{symbol:'ALPHA',exchange:'NSE',isin:'TEST',quantity:100},portfolio:{totalValue:1e6},available:{identified:true,issuer:true,quote:{price:1000}},
  peers:[],score:78,rank:1,drawdown:-55,volatility:37,
  plan:{verdict:{score:78},action:{},ratingSections:[section('finance',91),section('value',41,true),{...section('price',62),checks:[{id:'safety',score:62,status:'ok',hasData:true}]}],
    position:{owned:true,shares:100,currentWeightPct:10,portfolioBaseInr:1e6,maxSinglePct:12},decision:{state:'AT_OR_BELOW_CAP',cap:.1}},...overrides});
const quote=(data={})=>({status:'ready',data:{providerSymbol:'ALPHA.NS',dividendBasis:'TRAILING_365_DAY_EVENTS',dividendPerShare:20,...data}});
const matrix=(rows,opts={})=>Object.fromEntries(comparisonScorecard(rows,{complete:true,...opts}).map(r=>[r.id,r.cells]));
it('reuses section scores, marks provisional and missing evidence, distinguishes risk and exposure',()=>{
  const m=matrix([row()]);
  expect(m.overall[0]).toMatchObject({label:'78/100',status:'positive'});
  expect(m.finance[0]).toMatchObject({label:'91/100',status:'positive'});
  expect(m.value[0]).toMatchObject({label:'41/100',status:'weak',provisional:true});
  expect(m.price[0]).toMatchObject({label:'62/100',status:'mixed'});
  expect(m.drawdown[0].status).toBe('critical');
  expect(m.volatility[0].status).toBe('weak');
  expect(m.exposure[0]).toMatchObject({label:'Approaching limit',status:'mixed'});
  expect(m.rank[0]).toMatchObject({label:'#1',detail:'Verified rank'});
});
it('separates research rank from verified score and suppresses rank while loading',()=>{
  const research=row({score:null,rank:null,researchScore:58,researchRank:2,researchCount:3,researchLabel:'Market research'});
  const m=matrix([research]);
  expect(m.overall[0].status).toBe('unknown');
  expect(m.research[0]).toMatchObject({label:'58/100',provisional:true});
  expect(m.rank[0].detail).toContain('Research rank');
  expect(matrix([research],{complete:false}).rank[0].label).toBe('Pending');
});
it('uses exact trailing events for yield and held-share annual income, including zero',()=>{
  const r=row(), map=new Map([[stock,quote()]]);
  let m=matrix([r],{dividendQuotes:map});
  expect(m.yield[0].label).toBe('2.00%');
  expect(m.payout[0].label).toBe('₹20.00');
  expect(m.income[0].label).toBe('₹2,000.00');
  map.set(stock,quote({dividendPerShare:0}));
  m=matrix([r],{dividendQuotes:map});
  expect(m.income[0].label).toBe('₹0.00');
  expect(m.yield[0].label).toBe('0.00%');
});
it('rejects wrong listing and negative/null payout, labels provider estimates distinctly',()=>{
  const r=row({dividend:{value:1.5,asOf:'2026-12-29'}});
  for(const invalid of [{providerSymbol:'OTHER.NS'},{dividendPerShare:-2},{dividendPerShare:null},{dividendBasis:'forward'}]){
    const m=matrix([r],{dividendQuotes:new Map([[stock,quote(invalid)]])});
    expect(m.payout[0].status).toBe('unknown');
    expect(m.yield[0].detail).toContain('payout unverified');
    expect(m.income[0]).toMatchObject({label:'₹1,500.00',detail:'Indicative · provider yield'});
  }
});
it('masks private data without hiding public dividend yield; handles conflicts and blocked exposure',()=>{
  const r=row(), options={dividendQuotes:new Map([[stock,quote()]])};
  let m=matrix([r],{...options,hidden:true});
  expect(m.exposure[0]).toMatchObject({label:'Values hidden',status:'unknown',detail:'Portfolio values hidden'});
  expect(m.income[0].label).toBe('••••');
  expect(m.yield[0].label).toBe('2.00%');
  m=matrix([r],{...options,conflict:true});
  expect(m.income[0].status).toBe('unknown');
  expect(m.exposure[0].status).toBe('unknown');
  r.plan.position.maxSinglePct=8;
  expect(matrix([r]).exposure[0].status).toBe('critical');
  r.plan.decision.state='BLOCKED';
  expect(matrix([r]).exposure[0].status).toBe('critical');
  r.portfolio.totalValue=500000;
  expect(matrix([r]).exposure[0].status).toBe('unknown');
});
it('explains unverified business classification even with five market checks available',()=>{
  const r=row({score:null,rank:null,researchScore:50,researchLabel:'Market research'});
  r.plan.businessType='unknown';
  r.plan.overallRating={score:null,summary:'Business classification is unverified.'};
  r.verifiedCoverage={coverageUsed:5,coverageApplicable:5};
  const m=matrix([r]);
  expect(m.overall[0]).toMatchObject({label:'Unavailable',detail:'Business classification unverified · company checks incomplete'});
  expect(m.research[0].label).toBe('50/100');
  expect(m.rank[0].label).toBe('Not comparable');
});
it('explains verified coverage, provisional evidence and restricted histories separately',()=>{
  const r=row({score:null,rank:null});
  r.plan.businessType='order_driven';
  r.plan.overallRating={score:null,summary:'At least 8 checks are needed'};
  r.verifiedCoverage={coverageUsed:5,coverageApplicable:13};
  expect(matrix([r]).overall[0].detail).toContain('5/13 verified checks');
  r.plan.overallRating.provisional=true;
  expect(matrix([r]).overall[0].detail).toContain('filing verification incomplete');
  r.available.restricted=true;r.available.history='Archive gaps';
  expect(matrix([r]).overall[0].detail).toBe('Archive gaps');
});

it('only flags a severe decline with the same evidence as the individual stock view',()=>{
  const r=row();
  expect(matrix([r]).drawdown[0].status).toBe('critical');
  for(const patch of [{trading_days:100},{start_date:'2026-08-01'}]){
    expect(matrix([{...r,stock:{...stock,...patch}}]).drawdown[0].status).toBe('weak');
  }
  expect(matrix([{...r,stock:{...stock,coverage:{basis:'RAW'}}}]).drawdown[0].status).toBe('unknown');
  expect(matrix([{...r,drawdown:-110,volatility:-3}]).drawdown[0].status).toBe('unknown');
  r.available.restricted=true;
  expect(matrix([r]).drawdown[0].status).toBe('unknown');
  expect(matrix([r]).overall[0].status).toBe('unknown');
});
it('never leaks position colour or income on a mismatched holding or privacy mode',()=>{
  const r=row(), options={dividendQuotes:new Map([[stock,quote()]])};
  for(const patch of [{exchange:'BSE'},{isin:'WRONG'},{quantity:10}]){
    const altered={...r,holding:{...r.holding,...patch}};
    expect(matrix([altered],options).exposure[0].status).toBe('unknown');
    expect(matrix([altered],options).income[0].status).toBe('unknown');
  }
  for(const cap of [2,10,15]){
    r.plan.position.maxSinglePct=cap;
    expect(matrix([r],{...options,hidden:true}).exposure[0]).toMatchObject({status:'unknown',label:'Values hidden'});
  }
});
it('best comparable label requires matching dated, verified weighted factors, never changes the colour',()=>{
  const make=(score,period='2026-09-30',businessType='general')=>{
    const r=row();r.plan.businessType=businessType;
    r.plan.ratingSections=[{id:'finance',score,checks:[{id:'roce',title:'Profitability',period,score,status:'ok',hasData:true}]}];
    return r;
  };
  const a=make(40),b=make(35);
  const m=matrix([a,b]);
  expect(m.finance[0]).toMatchObject({status:'weak',best:true});
  expect(m.finance[1].best).toBeUndefined();
  expect(matrix([a,make(35,'2025-09-30')]).finance[0].best).toBeUndefined();
  expect(matrix([a,make(35,'2026-09-30','bank')]).finance[0].best).toBeUndefined();
  expect(matrix([a,make(40)]).finance[0].best).toBeUndefined();
  expect(matrix([a,b],{complete:false}).finance[0].best).toBeUndefined();
  b.plan.ratingSections[0].provisional=true;
  expect(matrix([a,b]).finance[0].best).toBeUndefined();
});

it('labels a relative rank with the rank, not its absolute quality score',()=>{
  const r=row();
  r.plan.ratingSections.push({id:'standing',score:79,checks:[{id:'peerRank',score:79,rankPosition:4,peerCount:3,rankEligible:true,status:'ok',hasData:true,statusLabel:'#4 of 4 same-type companies'}]});
  expect(matrix([r]).standing[0]).toMatchObject({label:'#4 of 4 same-type companies',status:'weak',detail:'79/100 comparable business quality'});
});
