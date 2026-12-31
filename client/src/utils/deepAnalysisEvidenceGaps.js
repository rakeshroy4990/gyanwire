// Explain missing evidence without changing the score, denominator or eligibility.
import { SCORECARD_METRICS } from './deepAnalysisBusinessType.js';

const MARKET = new Set(['growth','trend','safety','reward','timing']);
const NAMES = {growth:'Share returns',trend:'Price trend',safety:'Drawdown and volatility',reward:'Risk-adjusted return',timing:'Buying heat'};
const number = v => v != null && typeof v !== 'boolean' && String(v).trim() !== '' && Number.isFinite(Number(v));
const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0,10) : null;
const valuationKeys = model => model==='insurer' ? ['pev','p_ev','price_to_ev'] : ['bank','nbfc'].includes(model) ? ['pb'] : ['pe','pb','trailing_pe'];
const valuationName = model => model==='insurer' ? 'Price / embedded value (P/EV)' : ['bank','nbfc'].includes(model) ? 'P/B and profitability reference' : 'Comparable valuation';
const guidance = {
  insurer:'Issuer results and investor presentations: premium growth, VNB margin, policy persistency, solvency and embedded value.',
  bank:'Bank results and investor presentations: NII, NIM, loan/deposit growth, NPAs and regulatory capital.',
  nbfc:'Lender results: AUM, asset quality, credit cost, capital and funding mix.',
  order_driven:'Company results and order disclosures: backlog, inflow and conversion, returns and cash flow.',
  it_software:'Company results: constant-currency growth, margins, bookings and attrition.',
  market_services:'Company results: revenue, margins, returns, operating volumes and client concentration.',
  asset_heavy_services:'Company results: occupancy or revenue per unit, operating margin, lease-adjusted debt and cash flow.',
  general:'Company financial statements: sales, margins, capital returns, debt, interest cover and cash conversion.',
};

function fieldReason(stock, keys) {
  const f=stock?.fundamentals || {};
  const present=keys.filter(k=>number(f[k]));
  if (!present.length) return 'Metric not supplied';
  const cutoff=Date.parse(stock?.marketSession?.asOf);
  const today=day(stock?.marketSession?.asOf);
  const reasons=present.map(key=>{
    const e=f.metricEvidence ? f.metricEvidence[key] : {source:f.source,period:f.as_of_date,publishedAt:f.published_at??f.publishedAt,retrievedAt:f.fetchedAt};
    if (!e?.source) return 'Source metadata missing';
    const period=day(e.period);
    if (!period) return 'Reporting period missing';
    const age=(Date.parse(today)-Date.parse(period))/86400000;
    if (Number.isFinite(age) && age<0) return 'Future-dated reporting period';
    if (age>200) return 'Reporting period stale';
    if (e.publishedAt && Date.parse(e.publishedAt)>cutoff) return 'Publication after analysis cutoff';
    if (!e.publishedAt) {
      const retrieved=Date.parse(e.retrievedAt);
      if (!Number.isFinite(retrieved)) return 'Publication and retrieval dates missing';
      if (retrieved>cutoff) return 'Observation after analysis cutoff';
      if (cutoff-retrieved>7*86400000) return 'Provider observation stale';
      return 'Provider observation only; filing unverified';
    }
    return 'Reported figure cannot establish this check';
  });
  return reasons[0];
}

export function buildEvidenceGapAudit({stock,plan,availability,peerState}={}) {
  if (!plan || !availability?.identified || plan.isSampleData) return null;
  const checks=plan.healthChecks || (plan.ratingSections||[]).flatMap(s=>s.checks||[]);
  const model=plan.businessType || 'unknown';
  const definitions=new Map((SCORECARD_METRICS[model]||[]).map(([id,title,keys])=>[id,{title,keys}]));
  const groups=new Map();
  const add=(id,title,check,reason,detail)=>{
    if(!groups.has(id)) groups.set(id,{id,title,items:[]});
    groups.get(id).items.push({id:check.id,title:NAMES[check.id] || (check.id==='valuation'?valuationName(model):check.title),reason,detail});
  };
  for(const c of checks) {
    if (!c || (c.score!=null && c.hasData!==false && !['missing','stale'].includes(c.status))) continue;
    if (MARKET.has(c.id)) {
      const reason=availability.restricted ? availability.history : c.statusLabel || 'Price evidence incomplete';
      add('market','Price history',c,reason,c.plainMeaning);
    } else if (c.id==='peerRank') {
      if (model==='fund_or_trust') continue;
      add('peers','Peer comparison',c,peerState==='loading'?'Peer request pending':peerState==='failed'?'Peer request failed':c.statusLabel || 'Comparable peer evidence missing',c.plainMeaning);
    } else if (c.id==='valuation') {
      const reason=c.hasData && c.status==='ok' ? 'Comparable valuation reference or earnings basis missing' : fieldReason(stock,valuationKeys(model));
      add('valuation','Valuation',c,reason,c.plainMeaning);
    } else if (definitions.has(c.id) || c.id==='ownership') {
      const keys=definitions.get(c.id)?.keys || ['promoter_pledge_pct'];
      add('company','Company filings',c,c.status==='stale'?'Reporting period stale':fieldReason(stock,keys),c.hasData?c.plainMeaning:null);
    }
  }
  if (!groups.size && model!=='unknown') return null;
  const ordered=['company','valuation','market','peers'].map(k=>groups.get(k)).filter(Boolean);
  return {groups:ordered,companyGuidance:guidance[model]||null,
    classificationMissing:model==='unknown',
    headline:ordered.map(g=>({company:'Company metrics',valuation:'Valuation',market:'Price history',peers:'Peers'}[g.id])).join(' · ')};
}
