import { effectScope } from 'vue';
import { it, expect, vi, afterEach } from 'vitest';
import { useStockComparison, loadComparisonStock } from '../useStockComparison.js';
import { analysisFixture } from '../../../../e2e/fixtures/deepAnalysisBaseline.js';
import { buildDeepAnalysisPlan } from '../../utils/deepAnalysisPlan.js';

afterEach(()=>vi.unstubAllGlobals());
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
it('limits concurrent loads, isolates retries, clears on logout and discards late responses',async()=>{
  const pending=[];
  const scope=effectScope();
  const c=scope.run(()=>useStockComparison(()=>10,(stock,y,signal)=>new Promise((resolve,reject)=>
    pending.push({signal,done:()=>resolve({stock}),reject}))));
  for(let n=0;n<11;n++) c.add({symbol:'X'+n,isin:'I'+n});
  expect(c.rows).toHaveLength(10);
  expect(pending).toHaveLength(3);
  c.remove(c.rows[0]);
  expect(pending[0].signal.aborted).toBe(true);
  pending[0].done(); pending[1].reject(new Error('offline')); pending[2].done();
  await tick();
  expect(pending).toHaveLength(6);
  expect(c.rows[0].error).toBe('offline');
  expect(c.rows[1].data.stock.symbol).toBe('X2');
  c.retry(c.rows[0]);
  expect(c.rows[0].data).toBeNull();
  c.add({symbol:'Y',isin:'I2'});
  expect(c.notice.value).toContain('Already');
  scope.stop();
  pending.forEach(p=>p.done());
  await tick();
  expect(c.rows).toEqual([]);
  expect(pending.slice(3).every(p=>p.signal.aborted)).toBe(true);
});
it('loads only own peers and brief, preserving plan evidence, decision and cap',async()=>{
  const stock=analysisFixture();
  const responses=[stock,[],{holdings:[]}];
  const fetch=vi.fn(async()=>({ok:true,json:async()=>({data:responses.shift()})}));
  vi.stubGlobal('fetch',fetch);
  const signal=new AbortController().signal;
  const result=await loadComparisonStock(stock,10,signal);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[1][0]).toContain('selectedSymbol=HDFCBANK');
  expect(fetch.mock.calls.every(call=>call[1].signal===signal)).toBe(true);
  const single=buildDeepAnalysisPlan({stock,totalPortfolioInr:850000});
  const multi=buildDeepAnalysisPlan({stock:result.stock,peers:result.peers,analystBrief:result.brief,totalPortfolioInr:850000});
  for(const k of ['verdict','decision','asOfDate','overallRating','actionAdviceBlocked','position']) expect(multi[k]).toEqual(single[k]);
});
it('loads a searched BSE listing using its exact listing-scoped research endpoint',async()=>{
  const stock={...analysisFixture(),symbol:'RELIANCE',exchange:'BSE',listingId:103,isin:'INE999Z01019'};
  const brief={symbol:stock.symbol,exchange:stock.exchange,listingId:stock.listingId,isin:stock.isin};
  const fetch=vi.fn(async(input,options)=>{
    const url=new URL(input);
    let data;
    if(url.pathname.endsWith('/10y')) data=stock;
    else if(url.pathname.endsWith('/peers')) data=[];
    else if(url.pathname.endsWith('/brief/listing')){
      expect(options.method || 'GET').toBe('GET');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        symbol:stock.symbol,listingId:String(stock.listingId),isin:stock.isin
      });
      data={holdings:[brief]};
    }else throw new Error('Unexpected endpoint '+url.pathname);
    return {ok:true,json:async()=>({data})};
  });
  vi.stubGlobal('fetch',fetch);
  const signal=new AbortController().signal;
  const result=await loadComparisonStock(stock,10,signal);
  expect(result.stock).toEqual(stock);
  expect(result.brief).toEqual(brief);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls.every(call=>call[1].signal===signal)).toBe(true);
});
it('rejects a venue mismatch before loading peers',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({data:analysisFixture()})})));
  await expect(loadComparisonStock({symbol:'HDFCBANK',exchange:'BSE'},10,new AbortController().signal)).rejects.toThrow('Listing');
});
it('does not infer personal portfolio size or available cash',()=>{
  const plan=buildDeepAnalysisPlan({stock:analysisFixture(),snapshotContext:{account:'test'}});
  expect(plan.position.portfolioBaseInr).toBe(0);
  expect(plan.position.cashAvailableInr).toBe(0);
  expect(plan.decision.state).toBe('BLOCKED');
});
it('ready comparison rows refresh missing peer data independently without reloading the stock',async()=>{
  vi.useFakeTimers();
  const scope=effectScope();
  try {
    const stock=analysisFixture();
    const pending={symbol:'PEER',found:true,peerRefreshStatus:'queued'};
    const enriched={...pending,peerRefreshStatus:'complete',fundamentals:{pb:2}};
    const fetch=vi.fn(async()=>({ok:true,json:async()=>({data:[enriched]})}));
    vi.stubGlobal('fetch',fetch);
    const load=vi.fn(async()=>({stock,peers:[pending],available:{issuer:true}}));
    const c=scope.run(()=>useStockComparison(()=>10,load));
    c.add(stock);
    await vi.advanceTimersByTimeAsync(0);
    expect(c.rows[0].state).toBe('ready');
    await vi.advanceTimersByTimeAsync(3000);
    expect(c.rows[0].data.peers).toEqual([enriched]);
    expect(c.rows[0].state).toBe('ready');
    expect(load).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    c.remove(c.rows[0]);
    await vi.advanceTimersByTimeAsync(30000);
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally { scope.stop(); vi.useRealTimers(); }
});
