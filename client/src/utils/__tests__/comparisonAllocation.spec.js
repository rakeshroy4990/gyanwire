import {it,expect} from 'vitest';
import {allocate} from '../comparisonAllocation.js';
const row=(symbol,price,room,rank)=>({symbol,price,room,rank,score:90-rank,lot:1,volatility:22,reasons:[]});
const rows=[{...row('A',1000,50000,1),reasons:['over cap']},row('B',800,40000,2),row('C',1500,30000,3)];
const ctx={cash:100000,budget:100000,reserve:100};
it('matches worked acceptance case and loss cap',()=>{
  const plan=allocate(rows,ctx);
  expect(plan).toMatchObject({spent:70000,charges:100,remaining:29900});
  expect(plan.orders.map(r=>r.shares)).toEqual([50,20]);
  expect(allocate(rows,{...ctx,loss:10000}).spent).toBeLessThanOrEqual(50000);
  for(const cash of [0,799,null]) expect(allocate(rows,{...ctx,cash})).toMatchObject({spent:0,charges:0,remaining:100000});
});
it('preserves paise, lot size and shared limits independently of input order',()=>{
  for(let i=1;i<=250;i++){
    const group={label:'Sector',symbols:['B','C'],room:i*209.66};
    const input={...ctx,groups:[group],budget:i*323.57};
    const basket=[...rows,{...row('D',3.33,3499,4),lot:7}];
    const plan=allocate(basket,input);
    expect(plan).toEqual(allocate([...basket].reverse(),input));
    expect(Math.round((plan.spent+plan.charges+plan.remaining)*100)).toBe(Math.round(input.budget*100));
    expect(plan.remaining).toBeGreaterThanOrEqual(0);
    expect(plan.orders[2].shares%7).toBe(0);
    expect(plan.orders[0].amount+plan.orders[1].amount).toBeLessThanOrEqual(group.room+.001);
  }
});
