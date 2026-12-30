import {effectScope,ref,nextTick} from 'vue';
import {expect,it,vi} from 'vitest';
import {useComparisonDividends} from '../useComparisonDividends.js';
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const row=(symbol,exchange='NSE',extra={})=>({data:{stock:{symbol,exchange,...extra},available:{issuer:true}}});
it('loads each exact listing once and cancels removed or refreshed stock requests without blocking comparisons',async()=>{
  const a=row('ALPHA'), b=row('BETA','BSE',{bseCode:500001}), noCode=row('NO','BSE');
  const ready=ref([a,b,noCode]), pending=[];
  const load=vi.fn((symbol,options)=>new Promise(resolve=>pending.push({symbol,...options,resolve})));
  const scope=effectScope();
  const quotes=scope.run(()=>useComparisonDividends(()=>ready.value,load));
  await tick();
  expect(pending.map(r=>r.symbol)).toEqual(['ALPHA.NS','500001.BO']);
  expect(pending.every(r=>r.exactTrailing)).toBe(true);
  const stock=ready.value[1].data.stock;
  ready.value=[ready.value[1],ready.value[2]];
  await nextTick();
  expect(pending[0].signal.aborted).toBe(true);
  pending[0].resolve({providerSymbol:'ALPHA.NS',dividendBasis:'TRAILING_365_DAY_EVENTS'});
  pending[1].resolve({providerSymbol:'500001.BO',dividendBasis:'TRAILING_365_DAY_EVENTS',dividendPerShare:0});
  await tick();
  expect(quotes.size).toBe(1);
  expect(quotes.get(stock).status).toBe('ready');
  expect(load).toHaveBeenCalledTimes(2);
  scope.stop();
  expect(quotes.size).toBe(0);
});
it('fails dividend evidence independently when wrong provider or network error',async()=>{
  const ready=ref([row('ALPHA'),row('BETA')]);
  const scope=effectScope();
  const quotes=scope.run(()=>useComparisonDividends(()=>ready.value,async symbol=>{
    if(symbol==='ALPHA.NS') throw Error('offline');
    return {providerSymbol:'WRONG.NS',dividendBasis:'TRAILING_365_DAY_EVENTS'};
  }));
  await tick();
  expect([...quotes.values()].map(v=>v.status)).toEqual(['error','error']);
  scope.stop();
});
