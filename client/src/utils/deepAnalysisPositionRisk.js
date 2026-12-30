// Display-only personal risk. Never substitute a guessed position or cap.
const finite = n => typeof n==='number' && Number.isFinite(n);
const positive = n => finite(n) && n>0;
const money = n => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n);
const pct = n => n.toFixed(2)+'%';
export const DOWNSIDE_SCENARIOS = Object.freeze([5,10,20,30,50]);

export function buildPositionRisk({stock,availability,holding,plan,hidden,portfolio}={}) {
  if (!availability?.identified || availability.inactive || plan?.isSampleData || !positive(holding?.quantity) ||
    !stock?.exchange || stock.symbol!==holding.symbol || stock.exchange!==holding.exchange || ((stock.isin || holding.isin) && stock.isin!==holding.isin) ||
    portfolio?.identityConflicts?.includes(stock.symbol)) return null;
  // Avoid exposing even derived position size or risk via warning colours in privacy mode.
  if (hidden) return {status:'unknown',label:'Values hidden',hidden:true};
  const pos=plan?.position;
  const price=availability.quote?.price;
  const q=holding.quantity;
  const value=positive(price)?price*q:null;
  const base=pos?.portfolioBaseInr;
  const cap=pos?.maxSinglePct;
  const capEligible=pos?.owned && pos.shares===q && positive(base) && positive(portfolio?.totalValue) && Math.abs(base-portfolio.totalValue)<0.01 && finite(cap) && cap>=0 && cap<=100 &&
    !availability.restricted && value!=null;
  const weight=capEligible?100*value/base:null;
  const status=weight==null?'unknown':weight>cap+1e-9?'critical':weight+1e-9>=.8*cap?'mixed':'info';
  const label={critical:'Above configured limit',mixed:'Approaching limit',info:'Within limit',unknown:'Position limit unavailable'}[status];
  const excess=weight==null?null:Math.max(0,weight-cap);
  const scenarios=value==null?[]:DOWNSIDE_SCENARIOS.map(drop=>({drop:`−${drop}%`,loss:money(-value*drop/100),
    remaining:money(value*(1-drop/100)),status:drop>=50?'critical':drop>=20?'weak':'mixed'}));
  const cost=positive(holding.averagePrice)?q*holding.averagePrice:null;
  const gain=cost!=null && value!=null?value-cost:null;
  const dd=stock.maxDrawdownPct;
  const historical=value!=null && !availability.restricted && stock.coverage?.basis==='TOTAL_RETURN' &&
    stock.coverage.missingArchives===0 && finite(dd) && dd<=0 && dd>=-100
    ? {drawdown:pct(dd),impact:money(value*dd/100)} : null;
  return {
    status,label,hidden:false,value:value==null?null:money(value),
    weight:weight==null?null:pct(weight),cap:weight==null?null:pct(cap),excess:excess==null?null:excess.toFixed(2)+' percentage points',
    excessValue:weight==null?null:money(Math.max(0,value-base*cap/100)),
    profile:pos?.riskLabel||null,scenarios,historical,
    pnl:gain==null?null:{amount:money(gain),pct:pct(100*gain/cost),status:gain>0?'positive':gain<0?'weak':'info'},
  };
}
