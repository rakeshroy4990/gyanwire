// All internal balances are integer paise. Each group has one shared balance.
const paise=n=>Number.isFinite(n) && n>0 && n<=1e11 ? Math.floor(n*100+1e-6) : 0;
export function allocate(rows,{budget,cash,reserve,loss,groups=[]}) {
  const requested=paise(budget);
  const usable=Math.min(requested,paise(cash));
  const fee=paise(reserve);
  const pool=Math.min(Math.max(0,usable-fee),loss==null || loss==='' ? usable : 5*paise(loss));
  const names=rows.filter(r=>!r.reasons.length && r.price>0 && r.volatility>0 && r.score>0 &&
    Number.isInteger(r.lot) && r.lot>0 && paise(r.price)>0)
    .sort((a,b)=>a.rank-b.rank || a.symbol.localeCompare(b.symbol))
    .map(r=>({...r,unit:paise(r.price)*r.lot,weighting:r.score/r.volatility,target:0,cost:0}));
  const caps=[{label:'Spending limit',max:pool,items:names},
    ...groups.map(g=>({label:g.label,max:paise(g.room),items:names.filter(n=>g.symbols.includes(n.symbol))})),
    ...names.map(n=>({label:Object.keys(n.limits||{}).filter(k=>n.limits[k]===n.room).join(', ')||'Stock limit',max:paise(n.room),items:[n]}))];
  const left=(cap,key)=>cap.max-cap.items.reduce((s,n)=>s+n[key],0);
  // Increase each free target in proportion to score / volatility until a limit binds.
  let free=new Set(names);
  while(free.size) {
    let step=Infinity, binding;
    for(const cap of caps) {
      const w=cap.items.reduce((s,n)=>s+(free.has(n)?n.weighting:0),0);
      if(w>0 && left(cap,'target')/w<step) {step=left(cap,'target')/w; binding=cap;}
    }
    if(!binding) break;
    for(const n of free) n.target+=Math.max(0,step)*n.weighting;
    for(const n of binding.items) free.delete(n);
  }
  const room=n=>Math.min(...caps.filter(c=>c.items.includes(n)).map(c=>left(c,'cost')));
  for(const n of names) n.cost=Math.floor(Math.min(n.target,room(n))/n.unit)*n.unit;
  // Once all targets have been met or exceeded, fill remaining feasible lots in rank order.
  for(;;) {
    const choices=names.filter(n=>room(n)>=n.unit).sort((a,b)=>(b.target-b.cost)-(a.target-a.cost));
    if(!choices.length) break;
    const n=choices[0];
    n.cost+=n.target>n.cost ? n.unit : Math.floor(room(n)/n.unit)*n.unit;
  }
  const spent=pool-left(caps[0],'cost');
  const charges=spent ? fee : 0;
  return {spent:spent/100,charges:charges/100,remaining:(requested-spent-charges)/100,usable:usable/100,
    orders:names.map(n=>({symbol:n.symbol,amount:n.cost/100,shares:n.cost/n.unit*n.lot,
      binding:caps.filter(c=>c.items.includes(n)&&left(c,'cost')<n.unit).map(c=>c.label)}))};
}
