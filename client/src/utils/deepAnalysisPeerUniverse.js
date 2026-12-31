// Membership is independent of current score/financial coverage. No broad-sector guesses.
import { comparableTaxonomy } from './deepAnalysisTaxonomy.js';
import { currentCompanyObservation, currentMarketContext } from './deepAnalysisCompanyResearch.js';

import { researchBusinessType } from './deepAnalysisResearchVerdicts.js';

const norm = v => String(v || '').trim().toUpperCase().replace(/\.(NS|BO)$/,'');
const ids = s => [s?.isin && 'isin:'+norm(s.isin),s?.issuerSymbol && 'symbol:'+norm(s.issuerSymbol),s?.symbol && 'symbol:'+norm(s.symbol)].filter(Boolean);
const genericFields = [['trailing_pe','P/E','x'],['pb','P/B','x'],['dividend_yield_pct','Dividend yield','%'],
  ['roe_pct','ROE','%'],['roce_pct','ROCE','%'],['revenue_yoy_pct','Revenue growth','%'],['opm_pct','Operating margin','%'],['ebitda_margin_pct','EBITDA margin','%'],['earnings_yoy_pct','Earnings growth','%'],['debt_to_equity','Debt/equity','x'],['interest_coverage','Interest cover','x']];
const industryFields = {
  insurer:[['premium_growth_pct','Premium growth','%'],['vnb_margin_pct','VNB margin','%'],['solvency_ratio','Solvency','x'],['persistency_pct','Persistency','%'],['pev','P/EV','x'],['roe_pct','ROE','%'],['pb','P/B','x'],['dividend_yield_pct','Dividend yield','%']],
  bank:[['roa_pct','ROA','%'],['roe_pct','ROE','%'],['nim','NIM','%'],['gnpa_pct','Gross NPA','%'],['nnpa_pct','Net NPA','%'],['cet1_pct','CET1','%'],['pb','P/B','x'],['dividend_yield_pct','Dividend yield','%']],
  nbfc:[['roa_pct','ROA','%'],['roe_pct','ROE','%'],['nim','NIM','%'],['gnpa_pct','Gross NPA','%'],['nnpa_pct','Net NPA','%'],['pb','P/B','x'],['dividend_yield_pct','Dividend yield','%']],
};
const eligible = s => s?.symbol && s.found !== false && !s.isSampleData && !['DELISTED','SUSPENDED'].includes(s.status);

export function buildPeerUniverse(stock, peers = [], asOf = new Date().toISOString()) {
  const tax = comparableTaxonomy(stock) || (peers.some(p=>p.benchmarkPeer&&p.relatedPeer)?["Industry not identified","Business benchmarks"]:null);
  if (!eligible(stock) || !tax) return null;
  const classification=stock.peerClassification;
  const fields=industryFields[researchBusinessType(stock)] || genericFields;
  const seen = new Set(ids(stock));
  const row = (s,current=false) => {
    const metrics = Object.fromEntries(fields.flatMap(([key,label,unit]) => {
      const observationStock={...s, marketSession:{asOf}};
      const o=currentCompanyObservation(observationStock,key)||currentMarketContext(observationStock,key);
      if (!o || (['trailing_pe','pb'].includes(key) && o.value<=0)) return [];
      return [[key,{...o,label,unit}]];
    }));
    return {symbol:s.symbol,isin:s.isin,exchange:s.exchange,companyName:s.companyName||s.fundamentals?.company_name,
      current,related:Boolean(s.relatedPeer),candidate:Boolean(s.candidatePeer),benchmark:Boolean(s.benchmarkPeer),directoryPeer:Boolean(s.directoryPeer),sourceUrl:s.benchmarkSourceUrl||s.peerClassification?.sourceUrl,metrics,
      refreshStatus:s.peerRefreshStatus,dataAvailable:Boolean(Object.keys(metrics).length)};
  };
  const rows=[row(stock,true)];
  for(const p of peers||[]) {
    if(!eligible(p))continue;
    const identity=ids(p);
    if(!identity.length||identity.some(id=>seen.has(id)))continue;
    const pt=comparableTaxonomy(p);
    const sameCode=classification?.industryCode && p.peerClassification?.industryCode===classification.industryCode;
    const sameGroup=classification?.sourceUrl && p.peerClassification?.sourceUrl && classification.group===p.peerClassification.group;
    const exact=pt && tax.every((v,i)=>v===pt[i]);
    // Imported basic-industry code is authoritative; a missing/conflicting code must not enter it.
    const context=Boolean(p.relatedPeer && (p.benchmarkPeer && /^https:\/\//i.test(p.benchmarkSourceUrl||'') || p.candidatePeer && classification?.industryCode));
    if(!context && (classification?.industryCode ? !sameCode : !(exact || (sameGroup && p.relatedPeer))))continue;
    identity.forEach(id=>seen.add(id));
    rows.push(row(p));
  }
  const direct=rows.slice(1).filter(r=>!r.related);
  const available=direct.filter(r=>r.dataAvailable).length;
  return {industry:classification?.industry||tax[1],group:classification?.group||tax[0],industryCode:classification?.industryCode,
    sourceUrl:classification?.sourceUrl,source:classification?.industryCode?'Imported industry master':classification?.sourceUrl?'Verified issuer group':'Available directory / provider membership',
    rows:[rows[0],...rows.slice(1).sort((a,b)=>Number(a.related)-Number(b.related)||a.symbol.localeCompare(b.symbol))],
    directCount:direct.length,availableCount:available,relatedCount:rows.filter(r=>r.related&&!r.candidate).length,candidateCount:rows.filter(r=>r.candidate).length,fields};
}
