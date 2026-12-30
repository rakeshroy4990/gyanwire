import {expect,it} from 'vitest';
import {benchmark} from '../../../../scripts/comparison-benchmark.mjs';
const windows=['up','down','flat'].map((regime,i)=>({
  asOf:'2025-0'+(i+1)+'-01',end:'2025-0'+(i+2)+'-01',regime,budget:100000,roundTripCosts:100,
  includesDelisted:true,rows:[1,2,3].map(rank=>({
    rank,symbol:'S'+rank,lot:1,price:100,room:60000,score:90-rank*10,volatility:rank*10,reasons:[],
    publishedAt:'2024-11-01',snapshotAt:'2025-0'+(i+1)+'-01',totalReturn:i===2&&rank===3?-1:[.1,-.2,0][i],
  })),
}));
it('replays identical cash and costs including a complete loss on a delisting',()=>{
  const results=benchmark(windows);
  expect(results).toHaveLength(3);
  expect(results[0].maxDrawdown).toBeLessThan(-.2);
  expect(results[1].periods[2].net).toBeLessThan(results[0].periods[2].net);
  expect(results[2].meanIdleCash).toBeCloseTo(.399);
  expect(results[0].coverage).toBe(1);
});
it('refuses survivorship bias and future filings',()=>{
  expect(()=>benchmark([{...windows[0],includesDelisted:false}])).toThrow();
  const future=structuredClone(windows);
  future[0].rows[0].publishedAt='2026-01-01';
  expect(()=>benchmark(future)).toThrow();
});
