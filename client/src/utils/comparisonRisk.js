import {knownTaxonomy,normalizeTaxonomy} from './deepAnalysisTaxonomy.js';

export const riskPolicy={sector:.25,cluster:.20,threshold:.75,sessions:126};
function history(s) {
  const end=Date.parse(s.end_date);
  if(s.provenance?.origin!=='VERIFIED_MARKET'||s.marketSession?.latestCompletedSession!==s.end_date ||
     (s.coverage && (s.coverage.basis!=='TOTAL_RETURN'||s.coverage.missingArchives>0)))return null;
  const points=(s.recentSeries||[]).map(r=>[String(r.trade_date).slice(0,10),Number(r.tr_adj_close)])
    .filter(([d])=>Date.parse(d)>end-365*86400000 && Date.parse(d)<=end).sort(([a],[b])=>a.localeCompare(b));
  if(points.at(-1)?.[0]!==s.end_date)return null;
  const returns=new Map();
  for(let i=1;i<points.length;i++){
    const [d,value]=points[i], [prior,prev]=points[i-1];
    const change=value/prev-1;
    if(!(value>0 && prev>0) || !Number.isFinite(change) || Math.abs(change)>.35 || prior===d)return null;
    returns.set(prior+'/'+d,change);
  }
  return returns;
}
function correlation(a,b) {
  const avg=v=>v.reduce((x,y)=>x+y,0)/v.length;
  const x=avg(a),y=avg(b);
  const variance=(v,m)=>v.reduce((sum,value)=>sum+(value-m)**2,0);
  const divisor=Math.sqrt(variance(a,x)*variance(b,y));
  return divisor>0 ? a.reduce((sum,v,i)=>sum+(v-x)*(b[i]-y),0)/divisor : null;
}
export function jointRisk(rows,base,policy=riskPolicy){
  const errors=[], groups=[],pairs=[];
  const components=new Map();
  const sectors=new Map();
  const stocks=rows.map(r=>{
    const s=r.stock;
    const sector=normalizeTaxonomy([s.fundamentals?.providerSector,s.masterSector,s.fundamentals?.sector,s.sector].find(knownTaxonomy));
    if(!sector) errors.push(r.symbol+' sector unknown');
    if(!sectors.has(sector))sectors.set(sector,[]);
    sectors.get(sector).push(r);
    const series=history(s);
    if(!series)errors.push(r.symbol+' adjusted history missing, dates inconsistent or daily jump above 35%');
    components.set(r.symbol,new Set([r.symbol]));
    return {...r,series,sector};
  });
  if(new Set(stocks.map(r=>r.stock.end_date)).size>1)errors.push('Different closing sessions');
  const dates=[...(stocks[0]?.series?.keys() || [])].filter(d=>stocks.every(s=>s.series?.has(d)));
  if(dates.length<policy.sessions)errors.push('Only '+dates.length+' common sessions. Need '+policy.sessions);
  if(!errors.length) {
    const vectors=stocks.map(r=>dates.map(d=>r.series.get(d)));
    stocks.forEach((a,i)=>stocks.slice(0,i).forEach((b,j)=>{
      const rho=correlation(vectors[i],vectors[j]);
      if(rho==null) {errors.push(a.symbol+' / '+b.symbol+' correlation unavailable');return;}
      pairs.push({a:a.symbol,b:b.symbol,rho});
      if(rho>=policy.threshold) {
        const merged=new Set([...components.get(a.symbol),...components.get(b.symbol)]);
        merged.forEach(key=>components.set(key,merged));
      }
    }));
  }
  function group(label,members,limit){
    const current=members.reduce((s,r)=>s+r.existing,0);
    groups.push({label,symbols:members.map(r=>r.symbol),current,room:Math.max(0,base*limit-current),limit});
  }
  sectors.forEach((members,sector)=>{if(sector)group(sector,members,policy.sector);});
  for(const cluster of new Set(components.values()))if(cluster.size>1)
    group('Correlated · '+[...cluster].join(', '),rows.filter(r=>cluster.has(r.symbol)),policy.cluster);
  return {stocks,dates,errors,groups,pairs};
}

export function stress(risk,orders){
  const {stocks,dates}=risk;
  const scenario=(label,loss)=>{
    const parts=stocks.map(r=>{
      const rate=loss(r);
      const proposal=orders.find(o=>o.symbol===r.symbol)?.amount||0;
      return {symbol:r.symbol,before:r.existing*rate,after:(r.existing+proposal)*rate};
    });
    const sum=k=>parts.reduce((s,p)=>s+p[k],0);
    return {label,before:sum('before'),after:sum('after'),largest:parts.sort((a,b)=>b.after-a.after)[0]};
  };
  const scenarios=[.05,.1,.2,.3,.5].map(rate=>scenario('Market −'+rate*100+'%',()=>rate));
  for(const sector of new Set(stocks.map(r=>r.sector).filter(Boolean)))
    scenarios.push(scenario(sector+' −20%',r=>r.sector===sector ? .2 : 0));
  if(stocks.every(r=>Number.isFinite(r.drawdown)))scenarios.push(scenario('Separate historical drawdowns combined (hypothetical)',r=>Math.abs(r.drawdown)/100));
  const months=new Map();
  for(const d of dates){
    const key=d.slice(-10,-3);
    if(!months.has(key))months.set(key,[]);
    months.get(key).push(d);
  }
  const worst=[...months].slice(1,-1).filter(([,ds])=>ds.length>=15)
    .map(([month,ds])=>scenario('Worst common month · '+month,r=>1-ds.reduce((product,d)=>product*(1+r.series.get(d)),1)))
    .sort((a,b)=>b.after-a.after || b.before-a.before)[0];
  if(worst && (orders.some(o=>o.amount>0) || stocks.some(s=>s.existing>0)))scenarios.push(worst);
  return scenarios;
}
