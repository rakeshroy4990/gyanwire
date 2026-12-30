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
