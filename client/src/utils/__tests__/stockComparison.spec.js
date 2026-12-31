import {it,expect} from 'vitest';
import {rankStocks} from '../stockComparison.js';
const item=(symbol,score,coverageRatio=1,provisional=false)=>({stock:{symbol},available:{},plan:{verdict:{score},overallRating:{coverageRatio,provisional}}});
it('retains zero, ties, verified floor and excludes provisional and missing scores',()=>{
  const rows=rankStocks([item('B',90),item('A',90),item('C',0,.6),item('D',99,.59),item('E',99,1,true),item('F',null)]);
  expect(rows.map(r=>[r.symbol,r.rank])).toEqual([['A',1],['B',1],['C',3],['D',null],['E',null],['F',null]]);
});
import {chooseOne,assessPurchase} from '../stockComparison.js';
const buy=(score,coverageRatio=1,drawdown=-10)=>({score,evidence:{coverageRatio},drawdown,room:5000,reasons:[]});
it('screens before choosing, handles close calls, coverage and downside tie breaks',()=>{
  const top=buy(85), second=buy(84), blocked={...buy(99),reasons:['Over cap']};
  expect(chooseOne([blocked]).winner).toBeNull();
  expect(chooseOne([blocked,second,top]).close).toBe(true);
  expect(chooseOne([buy(85,.8),top]).winner).toBe(top);
  expect(chooseOne([buy(85,1,-20),top]).winner).toBe(top);
  expect(chooseOne([top,buy(85)]).tied).toHaveLength(2);
});
it('fails closed with missing quotes, stale account, unknown lot, low liquidity and suppressed actions',()=>{
  const result=assessPurchase({available:{},stock:{},rank:1,score:95},{now:Date.now()});
  expect(result.room).toBe(0);
  expect(result.reasons).toEqual(expect.arrayContaining(['Refresh verified price and history','Refresh portfolio and cash','Verify lot size','Liquidity limit insufficient','No purchase permission']));
});
export function permitted(){
  const now=Date.parse('2026-12-29T10:30:00Z');
  const savedAt=new Date(now).toISOString();
  const row={...buy(82),rank:1,volatility:22,available:{quote:{exchange:'NSE',price:800,retrievedAt:savedAt}},
    stock:{isin:'TEST',exchange:'NSE',series:'EQ',adv20_inr:90000000,end_date:'2026-12-29',provenance:{origin:'VERIFIED_MARKET'},marketSession:{asOf:savedAt,latestCompletedSession:'2026-12-29'}},
    plan:{action:{code:'buy'},amountRange:{kind:'buy',maxInr:60000},decision:{state:'AT_OR_BELOW_CAP',cap:.09},
    position:{currentValue:0},priceZones:{buyRangeLow:770,buyRangeHigh:810},nextSteps:[{amountMaxInr:40000}]}};
  return {row,ctx:{now,savedAt,base:1000000,cash:110000,budget:100000}};
}
it('respects first tranche, one-lot affordability and snapshot expiry',()=>{
  const {row,ctx}=permitted();
  expect(assessPurchase(row,ctx).room).toBe(40000);
  expect(assessPurchase(row,{...ctx,cash:799}).room).toBe(0);
  expect(assessPurchase(row,{...ctx,now:ctx.now+1800001}).room).toBe(0);
});
const researchItem=(symbol,score,kind='market',ids=['growth','trend','safety','reward','timing'])=>{
  const a=item(symbol,null);
  a.plan.researchRating={score,label:kind==='market'?'Market research':'Core research',breakdown:{kind,stages:[{factors:ids.map(id=>({id}))}]}};
  return a;
};
it('ranks comparable research scores higher-first, with ties, while keeping verified ranks and purchase scores separate',()=>{
  const rows=rankStocks([researchItem('LOW',50),researchItem('HIGH',58),researchItem('TIED',58),
    researchItem('OTHER',99,'core'),researchItem('PARTIAL',95,'market',['growth','trend','safety']),
    item('VERIFIED',75)]);
  expect(rows[0]).toMatchObject({symbol:'VERIFIED',rank:1,score:75});
  expect(rows.filter(r=>r.researchCount===3).map(r=>[r.symbol,r.researchRank,r.researchGap,r.rank,r.score]))
    .toEqual([['HIGH',1,0,null,null],['TIED',1,0,null,null],['LOW',3,8,null,null]]);
  expect(rows.filter(r=>['OTHER','PARTIAL'].includes(r.symbol)).every(r=>r.researchRank===null)).toBe(true);
  expect(assessPurchase(rows.find(r=>r.symbol==='HIGH'),{now:Date.now()}).room).toBe(0);
});
it('excludes restricted and sample data and retains zero research scores',()=>{
  const restricted=researchItem('BLOCK',99);restricted.available.restricted=true;
  const sample=researchItem('SAMPLE',99);sample.plan.isSampleData=true;
  const rows=rankStocks([restricted,sample,researchItem('ZERO',0),researchItem('ONE',1)]);
  expect(rows.filter(r=>r.researchScore!=null).map(r=>[r.symbol,r.researchRank])).toEqual([['ONE',1],['ZERO',2]]);
});

it('shows limited metric research without claiming a comparable rank or purchase eligibility',()=>{
  const a=researchItem('LICI',86,'limited_metric',['roe']);
  const b=researchItem('OTHER',72,'limited_metric',['roe']);
  for (const row of [a,b]) {row.plan.researchRating.limited=true;row.plan.researchRating.label='ROE research';}
  const rows=rankStocks([a,b]);
  expect(rows.every(r=>r.score===null && r.rank===null && r.researchRank===null && r.researchGroup===null)).toBe(true);
  expect(rows.find(r=>r.symbol==='LICI').researchScore).toBe(86);
  expect(assessPurchase(rows[0],{now:Date.now()}).room).toBe(0);
});
