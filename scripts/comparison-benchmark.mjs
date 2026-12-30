// Each window is an independent new-money deployment, closed at period end.
// Inputs must be archived decisions, not ratings rebuilt from current data.
import {allocate} from '../client/src/utils/comparisonAllocation.js';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function benchmark(windows){
  if(!windows.length) throw Error('No dated decision windows');
  let previous=-Infinity;
  for(const w of windows){
    const start=Date.parse(w.asOf),end=Date.parse(w.end);
    if(!(start>=previous && end>start && w.includesDelisted && w.budget>0 && w.rows.length &&
      w.rows.every(r=>Date.parse(r.publishedAt)<=start && Date.parse(r.snapshotAt)<=start &&
      Number.isFinite(r.totalReturn) && r.totalReturn>=-1 && Array.isArray(r.reasons))))
      throw Error('Missing point-in-time evidence, delisted coverage, outcome or valid dates');
    previous=end;
  }
  return ['score / volatility','equal weight','highest eligible'].map(method=>{
    let nav=1,peak=1,maxDrawdown=0,turnover=0,uninvested=0,downside=0,eligible=0,total=0;
    const periods=[];
    for(const w of windows){
      const pool=w.rows.filter(r=>r.score>0 && !r.reasons.length && r.volatility>0 && r.room>=r.price*r.lot)
        .sort((a,b)=>a.rank-b.rank || a.symbol.localeCompare(b.symbol));
      eligible+=pool.length;
      total+=w.rows.length;
      const candidates=method==='equal weight'?pool.map(r=>({...r,score:1,volatility:1})):
        method==='highest eligible'?pool.slice(0,1):pool;
      const {orders,spent,charges,remaining}=allocate(candidates,{budget:w.budget,cash:w.budget,reserve:w.roundTripCosts,groups:w.groups});
      const pnl=orders.reduce((s,o)=>s+o.amount*pool.find(r=>r.symbol===o.symbol).totalReturn,0);
      const net=(pnl-charges)/w.budget;
      const idle=remaining/w.budget;
      uninvested+=idle;
      turnover+=(2*spent+pnl)/w.budget;
      downside+=Math.min(0,net)**2;
      nav*=1+net;
      peak=Math.max(nav,peak);
      maxDrawdown=Math.min(maxDrawdown,nav/peak-1);
      periods.push({asOf:w.asOf,regime:w.regime,net,idle});
    }
    return {method,periods,compoundReturn:nav-1,maxDrawdown,downsideDeviation:Math.sqrt(downside/windows.length),
      meanTurnover:turnover/windows.length,meanIdleCash:uninvested/windows.length,coverage:eligible/total};
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(benchmark(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2));
