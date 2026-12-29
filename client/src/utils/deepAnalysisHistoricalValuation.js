import { currentCompanyObservation } from './deepAnalysisCompanyResearch.js';
import { scoreLabel } from './deepAnalysisScoreLabel.js';

const SOURCE='YAHOO_LIVE_FUNDAMENTALS';
const MS=86400000;
const dateInIst=t=>new Date(t+330*60000).toISOString().slice(0,10);
const monthIndex=m=>Number(m.slice(0,4))*12+Number(m.slice(5,7));
const format=n=>Number(n.toFixed(2)).toLocaleString('en-IN');
const validDay=d=>typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
  && Number.isFinite(Date.parse(d)) && new Date(Date.parse(d)).toISOString().slice(0,10)===d;

export function historicalValuation(stock,model) {
  const history=stock?.valuationHistory;
  const identity=stock?.isin && stock?.issuerSymbol ? stock.isin+':'+stock.issuerSymbol:null;
  if(!identity || history?.identity!==identity || history?.basis!=='observed_monthly_provider_multiples'
     || history?.source!==SOURCE || ['unknown','fund_or_trust','insurer'].includes(model)) return null;
  const cutoff=Date.parse(stock?.marketSession?.asOf);
  if(!Number.isFinite(cutoff)) return null;
  const keys=['bank','nbfc'].includes(model)?[['pb','P/B']]:[['trailing_pe','Trailing P/E'],['pb','P/B']];
  let collecting=null;
  for(const [key,title] of keys) {
    const current=currentCompanyObservation(stock,key);
    if(!current || current.filed || current.source!==SOURCE || current.value<=0) continue;
    const denominator=key==='trailing_pe'?currentCompanyObservation(stock,'eps_ttm'):
      currentCompanyObservation(stock,'book_value_per_share') || currentCompanyObservation(stock,'bookValue');
    if(denominator && denominator.value<=0) continue;
    const currentTime=Date.parse(current.observedAt);
    if(!Number.isFinite(currentTime)) continue;
    const currentMonth=dateInIst(currentTime).slice(0,7);
    const byMonth=new Map();
    for(const r of history.observations || []) {
      const observed=Date.parse(r.observedAt);
      if(r.identity!==identity || r.source!==SOURCE || r.metric!==key || typeof r.value!=='number' || !Number.isFinite(r.value) || r.value<=0
          || !Number.isFinite(observed) || observed>=currentTime || observed>cutoff || !validDay(r.period)) continue;
      const observedDay=dateInIst(observed), month=observedDay.slice(0,7);
      const age=(Date.parse(observedDay)-Date.parse(r.period))/MS;
      if(r.month!==month || month>=currentMonth || monthIndex(currentMonth)-monthIndex(month)>60 || age<0 || age>200) continue;
      if(!byMonth.has(month) || observed>byMonth.get(month).observed) byMonth.set(month,{value:r.value,observed,month});
    }
    const months=[...byMonth.values()].sort((a,b)=>a.observed-b.observed);
    const span=months.length?monthIndex(months.at(-1).month)-monthIndex(months[0].month):0;
    const count=months.length;
    if(count<6 || span<5) {
      const pending={id:'research_history_'+key,title:'Own '+title+' history',headlineValue:count+' prior month'+(count===1?'':'s')+' recorded',
        score:null,status:'ok',hasData:true,statusLabel:'Building history',evidenceBasis:'company_research',
        plainMeaning:'Needs at least 6 distinct prior months spanning 5 months. Real provider observations only; no historical values reconstructed from today\'s earnings.'};
      if(!collecting || count>collecting.count) collecting={count,checks:[pending]};
      continue;
    }
    const values=months.map(r=>r.value).sort((a,b)=>a-b), i=Math.floor(count/2);
    const median=count%2?values[i]:(values[i-1]+values[i])/2;
    const ratio=current.value/median;
    const score=ratio<=.9?86:ratio<=1.15?68:ratio<=1.4?46:28;
    const label=ratio<=.9?'Below own median':ratio<=1.15?'Near own median':'Above own median';
    const check={id:'research_history_'+key,title:'Own '+title+' history',headlineValue:format(current.value)+'x vs '+format(median)+'x median',
      score,status:'ok',hasData:true,statusLabel:'Historical observation score',evidenceBasis:'provisional_research',
      period:current.period,source:SOURCE,
      asOf:current.asOf,comparison:{type:'history',metric:key,label:title,current:current.value,median,symbol:stock.symbol,
        peers:months.slice(-6).map(m=>({symbol:m.month,value:m.value})),count,period:current.period,source:SOURCE,observed:current.asOf},
      plainMeaning:count+' distinct prior monthly observations · '+months[0].month+' to '+months.at(-1).month+'. Same issuer and multiple basis. This compares recorded market multiples, not fair value or a complete 5-year valuation history.'};
    return {count,label:label+' · '+score+'/100',tone:scoreLabel(score).tone,state:'ready',provisional:true,
      reason:check.headlineValue+' · '+count+' months',actionLabel:'Review history',checks:[check],evidenceIds:[check.id],asOf:current.asOf,
      method:'Own recorded valuation history only. No target price or trade decision inferred.'};
  }
  return collecting;
}
