import {it,expect} from 'vitest';
import {jointRisk,stress} from '../comparisonRisk.js';
function fixture(symbol,existing=10000){
  const recentSeries=Array.from({length:210},(_,i)=>({trade_date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),tr_adj_close:200+Math.sin(i)*2-i/10}));
  const end_date=recentSeries.at(-1).trade_date;
  return {symbol,existing,drawdown:-40,stock:{recentSeries,end_date,marketSession:{latestCompletedSession:end_date},provenance:{origin:'VERIFIED_MARKET'},sector:'Bank'}};
}
it('aligns periods, detects concentration, computes losses and replays a common month',()=>{
  const risk=jointRisk([fixture('A'),fixture('B',5000)],100000);
  expect(risk.errors).toEqual([]);
  expect(risk.pairs[0].rho).toBeCloseTo(1);
  expect(risk.groups.map(g=>g.room)).toEqual([10000,5000]);
  const scenarios=stress(risk,[{symbol:'B',amount:5000}]);
  expect(scenarios.find(s=>s.label==='Market −20%')).toMatchObject({before:3000,after:4000});
  expect(scenarios.find(s=>s.label==='Market −5%').after).toBe(1000);
  expect(scenarios.find(s=>s.label==='Market −50%').after).toBe(10000);
  expect(scenarios.find(s=>s.label.startsWith('Separate')).after).toBe(8000);
  expect(scenarios.at(-1).label).toContain('Worst common month');
});
it('blocks short, unadjusted, misdated and discontinuous histories',()=>{
  for(const mutate of [s=>s.recentSeries.splice(0,100),s=>s.coverage={basis:'RAW'},s=>s.end_date='2025-12-31',s=>s.recentSeries[20].tr_adj_close*=5,s=>s.sector='unknown']){
    const x=fixture('X');mutate(x.stock);
    expect(jointRisk([x,fixture('Y')],100000).errors.length).toBeGreaterThan(0);
  }
});
