// Display-only research: never used by overall ratings, position sizing or orders.
import { currentCompanyObservation } from './deepAnalysisCompanyResearch.js';
import { businessTypeFromStock } from './deepAnalysisBusinessType.js';
import { scoreCompanyMetric } from './deepAnalysisMetricScore.js';
import { scoreLabel } from './deepAnalysisScoreLabel.js';
import { comparableTaxonomy } from './deepAnalysisTaxonomy.js';
import { historicalValuation } from './deepAnalysisHistoricalValuation.js';

const operating = new Set(['general','market_services','it_software','order_driven','asset_heavy_services']);
const finance = new Set(['bank','nbfc']);
const clean = v => String(v || '').trim().toLowerCase();
const known = v => v && !['unknown','nse/bse','n/a','na','indian stocks','unclassified','other','-'].includes(clean(v));
const firstKnown = (...values) => values.find(known) || '';
export function researchBusinessType(stock, model=businessTypeFromStock(stock)) {
  if (stock?.isin && stock.peerClassification?.sourceUrl && stock.peerClassification.model===model) return model;
  const f=stock?.fundamentals || {};
  const industry=firstKnown(f.providerIndustry,f.industry,stock?.masterIndustry,stock?.industry);
  const sector=firstKnown(f.providerSector,f.sector,stock?.masterSector,stock?.sector);
  const name=firstKnown(f.company_name,stock?.companyName,stock?.name);
  // Capital-markets taxonomy can include balance-sheet finance businesses,
  // brokers and actual market infrastructure. Industrial leverage thresholds
  // must not be applied to the ambiguous or finance-named group.
  const financialTaxonomy=f.isFinancial===true || /financial|insurance|bank|fund|reit|trust/i.test(sector+' '+industry);
  if (operating.has(model) && (financialTaxonomy || /\b(finance|finvest|financial services|investments?)\b/i.test(name))
    && !(model==='market_services' && /\b(depository|registrar|stock exchange|financial data)\b/i.test(industry+' '+name))) return 'unknown';
  if (model!=='unknown') return model;
  // No fallback for financial companies, trusts, ambiguous or unclassified issuers.
  if (financialTaxonomy || /\b(finance|finvest|financial services|investments?)\b/i.test(name)) return model;
  if (/^(basic materials|industrials|consumer cyclical|consumer defensive|healthcare|technology|communication services|utilities|energy|real estate)$/i.test(sector) && known(industry)) return 'general';
  if (/\b(steel|aluminium|aluminum|copper|metal fabrication|cement|building materials|textile|specialty chemicals|paper|packaging|mining|electric utilities|utilities|telecom equipment|electronic components|engineering & construction|industrial distribution)\b/i.test(industry)) return 'general';
  return model;
}

function metric(stock, keys, id, title, unit, valid=()=>true) {
  for(const key of keys) {
    const o=currentCompanyObservation(stock,key);
    if (!o || !valid(o.value)) continue;
    const score=id==='currentLiquidity' ? (o.value>=1.5?72:o.value>=1?55:28)
      : id==='quickLiquidity' ? (o.value>=1?72:o.value>=.7?55:28) : scoreCompanyMetric(id,o.value);
    if (Number.isFinite(score)) return {...o,score,title,unit};
  }
  return null;
}
const show = m => m.title+' '+Number(m.value.toFixed(2)).toLocaleString('en-IN')+m.unit;
function detail(m) {
  return {id:'research_scored_'+m.key,title:m.title,headlineValue:Number(m.value.toFixed(2))+m.unit,
    score:m.score,status:'ok',hasData:true,source:m.source,sourceUrl:m.sourceUrl,period:m.period,
    statusLabel:'Research heuristic',evidenceBasis:'provisional_research',
    plainMeaning:m.basis+' ended '+m.period+' · '+m.source+' · '+(m.filed?'published ':'observed ')+m.asOf+'. Not used for trade decisions.'};
}

function health(stock,model) {
  let profit=[], risk=[];
  if (operating.has(model)) {
    const book=currentCompanyObservation(stock,'book_value_per_share') || currentCompanyObservation(stock,'bookValue');
    profit=[
      metric(stock,['roce_pct','roce'],'roce','ROCE','%'),
      metric(stock,['opm_pct','annual_operating_margin_pct'],'operatingMargin','Operating margin','%'),
      book && book.value<=0 ? null : metric(stock,['roe_pct','annual_roe_pct'],'roe','ROE','%'),
      metric(stock,['ebitda_margin_pct'],'ebitdaMargin','EBITDA margin','%'),
    ].filter(Boolean);
    risk=[
      metric(stock,['interest_coverage'],'interestCover','Interest cover','x'),
      model==='asset_heavy_services'?null:metric(stock,['debt_to_equity'],'debtEquity','Debt/equity','x',n=>n>=0),
    ].filter(Boolean);
  } else if (finance.has(model)) {
    profit=[metric(stock,['roa_pct','roa'],'roa','ROA','%')].filter(Boolean);
    risk=[
      metric(stock,['gnpa_pct','gnpa'],'gnpa','Gross NPA','%',n=>n>=0&&n<=100),
      metric(stock,['nnpa_pct','nnpa'],'nnpa','Net NPA','%',n=>n>=0&&n<=100),
      model==='bank'?metric(stock,['cet1_pct','cet1'],'cet1','CET1','%',n=>n>=0&&n<=100):null,
    ].filter(Boolean);
  }
  if (!profit.length) return null;
  // Annual, trailing and quarter-end ratios describe differing windows; don't
  // combine disparate fiscal years. Require a common reporting end or close
  // adjacent quarters (annual fallback is flagged by its own period).
  const matched=risks=>profit.flatMap(p=>risks.filter(r=>Math.abs(Date.parse(r.period)-Date.parse(p.period))<=100*86400000).map(r=>[p,r]));
  let pairs=matched(risk);
  if (!pairs.length && operating.has(model)) {
    const annualProfit=[
      metric(stock,['annual_operating_margin_pct'],'operatingMargin','Annual operating margin','%'),
      metric(stock,['annual_roe_pct'],'roe','Annual ROE','%'),
    ].filter(Boolean);
    const annualRisk=[
      metric(stock,['annual_interest_coverage'],'interestCover','Annual interest cover','x'),
      model==='asset_heavy_services'?null:metric(stock,['annual_debt_to_equity'],'debtEquity','Annual debt/equity','x',n=>n>=0),
    ].filter(Boolean);
    pairs=annualProfit.flatMap(p=>annualRisk.filter(r=>p.period===r.period && p.source===r.source
      && p.basis==='Annual statement' && r.basis==='Annual statement').map(r=>[p,r]));
  }
  const liquidityOnly=!pairs.length && operating.has(model) && model!=='asset_heavy_services';
  if(liquidityOnly) pairs=matched([
    metric(stock,['current_ratio'],'currentLiquidity','Current ratio','x',n=>n>=0),
    metric(stock,['quick_ratio'],'quickLiquidity','Quick ratio','x',n=>n>=0),
  ].filter(Boolean));
  if(!pairs.length) return null;
  // Pick the weakest corroborated pair, rather than hiding a risk behind another ratio.
  const [p,r]=pairs.sort((a,b)=>(a[0].score+a[1].score)-(b[0].score+b[1].score))[0];
  const score=Math.min(Math.round((p.score+r.score)/2), Math.min(p.score,r.score)<45?44:liquidityOnly?67:100);
  const band=scoreLabel(score);
  return {score,label:band.label+' · '+score+'/100',tone:band.tone,provisional:true,state:'ready',
    reason:show(p)+' · '+show(r),actionLabel:'Review risk',checks:[detail(p),detail(r)],
    evidenceIds:['research_scored_'+p.key,'research_scored_'+r.key],asOf:p.period,
    method:liquidityOnly?'Profitability and short-term liquidity only; leverage and debt servicing remain unverified. Score capped at Mixed. Not full company quality.':
      'Two independent dimensions: profitability and financial resilience. Weak evidence caps the result. This is a limited research score, not full company quality.'};
}

const canonical = s => String(s || '').toUpperCase().replace(/\.(NS|BO)$/,'');
const ids = stock => [stock?.isin && 'isin:'+canonical(stock.isin),stock?.issuerSymbol && 'symbol:'+canonical(stock.issuerSymbol),stock?.symbol && 'symbol:'+canonical(stock.symbol)].filter(Boolean);
function peerValuation(stock,model,peers,gap) {
  if (!operating.has(model)&&!finance.has(model)&&model!=='insurer') {
    gap.reason='classification';
    return null;
  }
  const tax=comparableTaxonomy(stock);
  if(!tax) { gap.reason='industry'; return null; }
  const keys=finance.has(model)?[['pb','P/B']]:model==='insurer'?[['pev','P/EV'],['p_ev','P/EV'],['price_to_ev','P/EV']]:[['trailing_pe','Trailing P/E'],['pb','P/B']];
  const cutoff=stock.marketSession?.asOf;
  const selfIds=ids(stock);
  if(!selfIds.length) { gap.reason='identity'; return null; }
  gap.reason='multiple';
  for(const [key,title] of keys) {
    const obs=currentCompanyObservation(stock,key);
    // Only same-source current market observations, not filing-dated historical multiples.
    if(!obs || obs.filed || obs.value<=0) continue;
    const eps=currentCompanyObservation(stock,'eps_ttm');
    const book=currentCompanyObservation(stock,'book_value_per_share')||currentCompanyObservation(stock,'bookValue');
    if (key==='trailing_pe' && eps && eps.value<=0 || key==='pb' && book && book.value<=0) continue;
    const seen=new Set(selfIds); const matches=[];
    for(const peer of peers || []) {
      if (peer?.isSampleData || peer?.status==='DELISTED' || peer?.status==='SUSPENDED' || peer?.referenceOnly || peer?.relatedPeer) continue;
      const identity=ids(peer);
      if(!identity.length || identity.some(id=>seen.has(id))) continue;
      const peerTax=comparableTaxonomy(peer);
      if(!peerTax || peerTax.some((v,i)=>v!==tax[i]) || researchBusinessType(peer)!==model) continue;
      const snapshot={...peer,marketSession:{asOf:cutoff}};
      const other=currentCompanyObservation(snapshot,key);
      if(!other || other.value<=0 || other.filed || other.period!==obs.period || other.asOf!==obs.asOf || other.source!==obs.source) continue;
      const peerEps=currentCompanyObservation(snapshot,'eps_ttm');
      const peerBook=currentCompanyObservation(snapshot,'book_value_per_share')||currentCompanyObservation(snapshot,'bookValue');
      if (key==='trailing_pe' && peerEps && peerEps.value<=0 || key==='pb' && peerBook && peerBook.value<=0) continue;
      identity.forEach(id=>seen.add(id));
      matches.push({symbol:peer.symbol,value:other.value});
    }
    if (gap.count==null || matches.length>gap.count) {
      Object.assign(gap,{reason:'peers',metric:title,count:matches.length,required:3});
      if (matches.length) {
        const sorted=matches.map(m=>m.value).sort((a,b)=>a-b), i=Math.floor(sorted.length/2);
        const median=sorted.length%2?sorted[i]:(sorted[i-1]+sorted[i])/2;
        gap.partialCheck={id:'research_direct_peer',title:'Direct peer '+title,
          headlineValue:obs.value.toFixed(2)+'x vs '+median.toFixed(2)+'x',score:null,status:'ok',hasData:true,
          evidenceBasis:'company_research',statusLabel:'Unscored comparison',period:obs.period,source:obs.source,asOf:obs.asOf,
          comparison:{type:'peer',metric:key,label:title,current:obs.value,median,symbol:stock.symbol,peers:matches,
            period:obs.period,source:obs.source,observed:obs.asOf,partial:true},
          plainMeaning:'Matched direct peer observation only. Three eligible issuers are required for a relative score.'};
      }
    }
    if(matches.length<3) continue;
    const sorted=matches.map(m=>m.value).sort((a,b)=>a-b), i=Math.floor(sorted.length/2);
    const median=sorted.length%2?sorted[i]:(sorted[i-1]+sorted[i])/2;
    const ratio=obs.value/median, score=ratio<=.9?86:ratio<=1.15?68:ratio<=1.4?46:28;
    const label=ratio<=.9?'Peer discount':ratio<=1.15?'Near peer median':'Peer premium';
    const number=n=>Number(n.toFixed(2)).toLocaleString('en-IN');
    const check={id:'research_peer_valuation',title:'Same-industry '+title,headlineValue:number(obs.value)+'x vs '+number(median)+'x median',score,status:'ok',hasData:true,
      evidenceBasis:'provisional_research',statusLabel:'Relative multiple score',period:obs.period,source:obs.source,
      asOf:obs.asOf, comparison:{type:'peer',metric:key,label:title,current:obs.value,median,
        symbol:stock.symbol,peers:matches,period:obs.period,source:obs.source,observed:obs.asOf},
      plainMeaning:matches.length+' distinct peers · '+matches.map(m=>m.symbol+' '+number(m.value)+'x').join(', ')+'. Same fiscal period '+obs.period+' · '+obs.source+' · observed '+obs.asOf+'. Relative price only; discount can reflect weak fundamentals. Not fair value.'};
    return {score,label:label+' · '+score+'/100',tone:scoreLabel(score).tone,state:'ready',provisional:true,reason:check.headlineValue+' · '+matches.length+' peers',
      actionLabel:'Compare peers',checks:[check],evidenceIds:[check.id],asOf:obs.asOf,method:'Peer multiple score only. No fair value or target price inferred.'};
  }
  return null;
}

export function buildResearchVerdicts(stock,model,peers) {
  if(!stock?.marketSession?.asOf || stock.isSampleData || ['DELISTED','SUSPENDED'].includes(stock.status)) return {};
  const researchModel=researchBusinessType(stock,model);
  const historical=historicalValuation(stock,researchModel);
  const valuationGap={};
  const peer=peerValuation(stock,researchModel,peers,valuationGap);
  return {finance:health(stock,researchModel),value:peer || (historical?.state==='ready'?historical:null),
    historical,valuationGap:peer?null:valuationGap};
}
