// Research-only fallbacks. These never enter the action plan or peer-switch engine.
import { currentCompanyObservation } from './deepAnalysisCompanyResearch.js';
import { researchBusinessType } from './deepAnalysisResearchVerdicts.js';
import { scoreCompanyMetric } from './deepAnalysisMetricScore.js';
import { scoreLabel } from './deepAnalysisScoreLabel.js';
import { comparableTaxonomy, samePeerIndustry } from './deepAnalysisTaxonomy.js';

const operating = new Set(['general','market_services','it_software','order_driven','asset_heavy_services']);
const lenders = new Set(['bank','nbfc']);
const definitions = model => lenders.has(model) ? [
  ['roa_pct','ROA','roa','%'], ['roe_pct','ROE','roe','%'], ['nim','NIM','nim','%'],
  ['gnpa_pct','Gross NPA','gnpa','%'], ['nnpa_pct','Net NPA','nnpa','%'], ['cet1_pct','CET1','cet1','%'],
  ['revenue_yoy_pct','Revenue growth','revenueGrowth','%'],
] : model==='insurer' ? [
  ['vnb_margin_pct','VNB margin','vnbMargin','%'], ['solvency_ratio','Solvency','solvency','x'],
  ['persistency_pct','Persistency','persistency','%'], ['premium_growth_pct','Premium growth','premiumGrowth','%'],
  ['roe_pct','ROE','roe','%'],
] : operating.has(model) ? [
  ['roe_pct','ROE','roe','%'], ['roce_pct','ROCE','roce','%'], ['opm_pct','Operating margin','operatingMargin','%'],
  ['ebitda_margin_pct','EBITDA margin','ebitdaMargin','%'], ['revenue_yoy_pct','Revenue growth','revenueGrowth','%'],
  ['earnings_yoy_pct','Earnings growth','salesGrowth','%'], ['interest_coverage','Interest cover','interestCover','x'],
  ['debt_to_equity','Debt/equity','debtEquity','x'], ['annual_roe_pct','Annual ROE','roe','%'],
  ['annual_interest_coverage','Annual interest cover','interestCover','x'], ['annual_debt_to_equity','Annual debt/equity','debtEquity','x'],
] : model==='unknown' ? [['roe_pct','ROE','roe','%'], ['annual_roe_pct','Annual ROE','roe','%']] : [];
const fmt = n => Number(n.toFixed(2)).toLocaleString('en-IN');
const eligible = s => s && s.found!==false && !s.isSampleData && !['DELISTED','SUSPENDED'].includes(s.status);
function metrics(stock, model) {
  const book=currentCompanyObservation(stock,'book_value_per_share') || currentCompanyObservation(stock,'bookValue');
  return definitions(model).flatMap(([key,title,id,unit])=>{
    const m=currentCompanyObservation(stock,key);
    if (!m || (id==='roe' && book?.value<=0) || (['debtEquity','gnpa','nnpa','cet1'].includes(id) && m.value<0)
        || (['gnpa','nnpa','cet1'].includes(id) && m.value>100)) return [];
    const score=scoreCompanyMetric(id,m.value);
    return Number.isFinite(score)?[{...m,title,id,unit,score}]:[];
  });
}
function check(m, title=m.title) {
  return {id:'research_scored_'+m.key,title,headlineValue:fmt(m.value)+m.unit,score:m.score,status:'ok',hasData:true,
    statusLabel:'Limited research score',evidenceBasis:'provisional_research',source:m.source,sourceUrl:m.sourceUrl,period:m.period,asOf:m.asOf,
    plainMeaning:`${m.basis} ended ${m.period} · ${m.source} · ${m.filed?'published':'observed'} ${m.asOf}. Research heuristic only.`};
}
export function limitedHealth(stock, model) {
  if (!eligible(stock)) return null;
  const all=metrics(stock,model).filter(m=>!['revenueGrowth','salesGrowth','premiumGrowth'].includes(m.id));
  if (!all.length) return null;
  // Show the weakest available dimension; never imply missing resilience is healthy.
  const m=all.reduce((a,b)=>b.score<a.score?b:a);
  const band=scoreLabel(m.score), c=check(m);
  const checks=all.map(x=>x===m?c:check(x));
  return {score:m.score,state:'partial',provisional:true,label:`${m.title} · ${m.score}/100`,tone:band.tone,
    reason:`${m.title} ${c.headlineValue} · ${band.label} on this metric`,checks,evidenceIds:[c.id],asOf:m.period,
    actionLabel:'Review financials',method:'Limited financial metric score. Full financial health requires comparable profitability and resilience evidence; missing checks are not assigned a score.'};
}
export function limitedValuation(stock, model, partialCheck) {
  if (!eligible(stock)) return null;
  if (partialCheck?.comparison?.median>0) {
    const {current,median,peers}=partialCheck.comparison;
    const ratio=current/median, score=ratio<=.9?86:ratio<=1.15?68:ratio<=1.4?46:28;
    const c={...partialCheck,score,statusLabel:'Limited peer multiple score',evidenceBasis:'provisional_research',
      plainMeaning:`Relative multiple compared with ${peers.length} direct peer(s). Small sample; no industry-wide valuation or fair value inferred.`};
    return {score,state:'partial',provisional:true,label:`Peer comparison · ${score}/100`,tone:scoreLabel(score).tone,reason:`${c.headlineValue} · ${peers.length} peer(s)`,
      checks:[c],evidenceIds:[c.id],asOf:c.asOf,actionLabel:'Compare direct peers',method:c.plainMeaning};
  }
  const pe=currentCompanyObservation(stock,'trailing_pe'), eps=currentCompanyObservation(stock,'eps_ttm');
  const yieldEligible=(operating.has(model)||model==='unknown') && pe?.value>0 && !(eps && eps.value<=0);
  if (!yieldEligible) {
    // Reuse the application's existing 12% cost of equity / 6% long-run
    // growth assumptions for a separately labeled, hypothetical P/B screen.
    if (!operating.has(model) && !lenders.has(model)) return null;
    const pb=currentCompanyObservation(stock,'pb'), roe=currentCompanyObservation(stock,'roe_pct');
    const book=currentCompanyObservation(stock,'bookValue') || currentCompanyObservation(stock,'book_value_per_share');
    if (!pb || !roe || !(pb.value>0) || !(roe.value>6) || (book && book.value<=0)
        || pb.period!==roe.period || pb.source!==roe.source || pb.filed!==roe.filed) return null;
    const reference=Math.max(.4,(roe.value-6)/6), ratio=pb.value/reference;
    const score=ratio<=1?88:ratio<=1.3?70:ratio<=1.8?48:28;
    const c={...check({...pb,score,unit:'x'},'P/B model comparison'),id:'research_pb_model',
      headlineValue:`${fmt(pb.value)}x vs ${fmt(reference)}x model`,plainMeaning:`ROE ${fmt(roe.value)}%. Reference = max(0.4, (ROE − 6%) ÷ (12% − 6%)). Assumes stable ROE, 12% cost of equity and 6% long-run growth. Hypothetical screen; not fair value.`};
    return {score,state:'partial',provisional:true,label:`P/B model · ${score}/100`,tone:scoreLabel(score).tone,reason:c.headlineValue,
      checks:[c],evidenceIds:[c.id],asOf:pb.asOf,actionLabel:'Check valuation basis',method:c.plainMeaning};
  }
  const yieldPct=100/pe.value;
  // Fixed, disclosed screening bands for trailing earnings yield only.
  const score=yieldPct>=8?86:yieldPct>=6?72:yieldPct>=4?55:yieldPct>=2?38:22;
  const band=scoreLabel(score);
  const c={...check({...pe,score,unit:'%'},'Trailing earnings yield'),id:'research_earnings_yield',headlineValue:`${fmt(yieldPct)}%`,
    plainMeaning:`100 ÷ trailing P/E (${fmt(pe.value)}x). Fixed screening bands: 8%+ = 86, 6%+ = 72, 4%+ = 55, 2%+ = 38, below 2% = 22. Not dividend yield, expected return, or fair value.`};
  return {score,state:'partial',provisional:true,label:`Earnings yield · ${score}/100`,tone:band.tone,
    reason:`${fmt(pe.value)}x trailing P/E · ${fmt(yieldPct)}% earnings yield`,checks:[c],evidenceIds:[c.id],asOf:pe.asOf,
    actionLabel:'Check valuation basis',method:'Absolute trailing earnings-yield screen only. Industry multiples or own valuation history are required for a relative valuation assessment. Growth and risk are not reflected in this screen.'};
}
const normalize=s=>String(s||'').trim().toUpperCase().replace(/\.(NS|BO)$/,'');
const identities=s=>[s.isin&&'isin:'+normalize(s.isin),s.issuerSymbol&&'symbol:'+normalize(s.issuerSymbol),s.symbol&&'symbol:'+normalize(s.symbol)].filter(Boolean);
const comparable=(a,b)=>a.key===b.key && a.period===b.period && a.basis===b.basis && a.filed===b.filed && a.source===b.source;
export function limitedStanding(stock, peers, model, asOf) {
  if (!eligible(stock)) return null;
  const tax=comparableTaxonomy(stock), self=metrics(stock,model);
  if (!tax || !self.length || model==='unknown' || model==='fund_or_trust') return null;
  const seen=new Set(identities(stock));
  const candidates=[];
  for (const peer of peers||[]) {
    if (!eligible(peer) || peer.relatedPeer || peer.referenceOnly || !peer.symbol) continue;
    const identity=identities(peer);
    if (!identity.length || identity.some(id=>seen.has(id)) || !samePeerIndustry(stock,peer) || researchBusinessType(peer)!==model) continue;
    const other=metrics({...peer,marketSession:{asOf:asOf||stock.marketSession?.asOf}},model);
    const shared=self.filter(m=>other.some(o=>comparable(m,o)));
    if (!shared.length) continue;
    identity.forEach(id=>seen.add(id));
    candidates.push({peer,other,shared});
  }
  // Choose the largest same-basis cohort on a common panel. Prefer at least
  // two independent metrics; a one-metric cohort is explicitly a metric rank.
  let best=null;
  for (const a of self) for (const b of [null,...self]) {
    if (b && a.id===b.id) continue;
    const seed=b?[a,b]:[a];
    const group=candidates.filter(c=>seed.every(m=>c.shared.includes(m)));
    if (!group.length) continue;
    const panel=self.filter(m=>group.every(c=>c.shared.includes(m))).filter((m,i,arr)=>arr.findIndex(x=>x.id===m.id)===i);
    const multi=panel.length>=2;
    if (!best || Number(multi)>Number(best.panel.length>=2) || (multi===(best.panel.length>=2) && (group.length>best.group.length || (group.length===best.group.length && panel.length>best.panel.length)))) best={panel,group};
  }
  if (!best) return null;
  const mean=ms=>Math.round(ms.reduce((a,m)=>a+m.score,0)/ms.length);
  const score=mean(best.panel);
  const render=ms=>ms.map(m=>({label:m.title,value:fmt(m.value)+m.unit,period:m.period,sourceUrl:m.sourceUrl,calculation:`${m.source} · ${m.asOf}`}));
  const ordered=best.group.map(({peer,other})=>{
    const ms=best.panel.map(m=>other.find(o=>comparable(m,o))), peerScore=mean(ms);
    return {symbol:peer.symbol,peerScore,currentScore:score,gap:peerScore-score,sharedMetrics:ms.length,metrics:render(ms),
      strongerMetrics:ms.filter((m,i)=>m.score>best.panel[i].score).map(m=>m.title),weakerMetrics:ms.filter((m,i)=>m.score<best.panel[i].score).map(m=>m.title)};
  }).sort((a,b)=>b.peerScore-a.peerScore||a.symbol.localeCompare(b.symbol));
  const rank=1+ordered.filter(p=>p.peerScore>score).length, tied=ordered.some(p=>p.peerScore===score);
  const ahead=ordered.filter(p=>p.peerScore<score).length, behind=rank-1, equal=ordered.length-ahead-behind;
  const small=ordered.length<3;
  const title=small?'Direct comparison':best.panel.length===1?best.panel[0].title+' research rank':'Research rank';
  const label=small ? (ordered.length===1 ? (ahead?'Ahead of '+ordered[0].symbol:behind?'Behind '+ordered[0].symbol:'Level with '+ordered[0].symbol) : title) :
    `${title} · ${tied?'Tied ':''}#${rank} of ${ordered.length+1}`;
  const reason=`${small?`${ahead} ahead · ${behind} behind · ${equal} tied · `:''}${best.panel.map(m=>m.title).join(', ')} · ${ordered.length} direct peer(s)`;
  const method='Limited research comparison on identical metric keys, reporting periods, sources and evidence basis. '+(small?'Too few peers for an industry rank. ':'Rank covers only these issuers; ties share a rank. ')+'Scores are research bands, not used for trade sizing or peer switches.';
  return {state:'partial',provisional:true,label,reason,actionLabel:'Compare',method,
    comparison:{provisional:true,researchComparable:true,peerCount:ordered.length,sharedPanelSize:best.panel.length,statusLabel:method,comparisonSector:tax[1],comparisonRows:[{symbol:stock.symbol,current:true,currentScore:score,metrics:render(best.panel)},...ordered]}};
}
