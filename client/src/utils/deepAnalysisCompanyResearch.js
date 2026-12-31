// Current company evidence for display only. Keep this independent of rating,
// trade eligibility, history and the sector-specific scoring denominator.
import { resolvedIssuer } from './deepAnalysisAvailability.js';

const PROVIDERS = new Set(['YAHOO_LIVE_FUNDAMENTALS', 'TICKERTAPE']);
const day = value => {
  if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const text=value.slice(0,10), parsed=Date.parse(text);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0,10)===text?text:null;
};
const finite = value => value != null && typeof value !== 'boolean' && String(value).trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null;

export function currentCompanyObservation(stock, key) {
  if (!resolvedIssuer(stock)) return null;
  const f = stock?.fundamentals;
  const cutoff = stock?.marketSession?.asOf;
  const now = Date.parse(cutoff);
  const value = finite(f?.[key]);
  const e = f?.metricEvidence ? f.metricEvidence[key] : {
    source:f?.source, period:f?.as_of_date, publishedAt:f?.published_at ?? f?.publishedAt, retrievedAt:f?.fetchedAt,
  };
  if (!e?.source || value == null || !Number.isFinite(now)) return null;
  const period = day(e.period);
  const age = (Date.parse(day(cutoff)) - Date.parse(period))/86400000;
  const published = Date.parse(e.publishedAt);
  const retrieved = Date.parse(e.retrievedAt);
  const annual = e.basis === 'annual_statement';
  if (!period || !Number.isFinite(age) || age < 0 || age > (annual ? 550 : 200)) return null;
  const filed = Boolean(e.publishedAt && Number.isFinite(published) && published <= now && day(e.publishedAt) >= period);
  const observed = !e.publishedAt && PROVIDERS.has(String(e.source).toUpperCase()) &&
    Number.isFinite(retrieved) && retrieved <= now && day(e.retrievedAt) >= period && now - retrieved <= 7*86400000;
  if (!filed && !observed) return null;
  return {key,value,period,asOf:filed ? day(e.publishedAt) : day(e.retrievedAt),source:e.source,
    observedAt:observed?e.retrievedAt:null,
    basis:annual?'Annual statement':e.basis==='ttm'?'Trailing 12 months':'Reported period',
    filed,calculation:e.calculation,sourceUrl:/^https:\/\//i.test(e.sourceUrl || '')?e.sourceUrl:null};
}

// A market multiple is observed at retrieval, not at the fiscal period end.
// When the provider omits that period, display only the fresh observation;
// never pass this fallback to rating, peer or historical-replay logic.
export function currentMarketContext(stock, key) {
  const dated=currentCompanyObservation(stock,key);
  if (dated) return dated;
  if (!['pe','trailing_pe','forward_pe','pb','ev_ebitda','dividend_yield_pct'].includes(key)
      || !resolvedIssuer(stock)) return null;
  const f=stock.fundamentals;
  const value=finite(f?.[key]);
  const e=f?.metricEvidence ? f.metricEvidence[key] : {
    source:f?.source,period:f?.as_of_date,publishedAt:f?.published_at ?? f?.publishedAt,retrievedAt:f?.fetchedAt,
  };
  const now=Date.parse(stock.marketSession?.asOf), retrieved=Date.parse(e?.retrievedAt);
  if (value==null || !PROVIDERS.has(String(e?.source).toUpperCase()) || e?.period || e?.publishedAt
      || !Number.isFinite(now) || !Number.isFinite(retrieved) || retrieved>now || now-retrieved>7*86400000) return null;
  return {key,value,period:null,asOf:day(e.retrievedAt),source:e.source,observedAt:e.retrievedAt,
    basis:'Provider market snapshot (reporting period not supplied)',filed:false};
}

const ANY_BUSINESS = [
  ['roe_pct','Return on equity','%','profit'],
  ['roa_pct','Return on assets','%','profit'],
  ['profit_margin_pct','Net profit margin','%','profit'],
  ['annual_roe_pct','Annual return on equity','%','profit'],
  ['annual_profit_margin_pct','Annual net profit margin','%','profit'],
];
const OPERATING = [
  ['opm_pct','Operating margin','%','profit'],
  ['annual_operating_margin_pct','Annual operating margin','%','profit'],
  ['ebitda_margin_pct','EBITDA margin','%','profit'],
  ['roce_pct','Return on capital employed','%','profit'],
  ['interest_coverage','Interest cover','x','interest'],
  ['debt_to_equity','Debt/equity','x','debt'],
  ['annual_debt_to_equity','Annual debt/equity','x','debt'],
  ['annual_interest_coverage','Annual interest cover','x','interest'],
  ['current_ratio','Current ratio','x','liquidity'],
  ['quick_ratio','Quick ratio','x','liquidity'],
];
const OPERATING_MODELS = new Set(['general','market_services','it_software','order_driven','asset_heavy_services']);
const money = v => Number(v.toFixed(2)).toLocaleString('en-IN');

function signal(v,type) {
  if (type==='profit') return v<0?'Negative':v===0?'Zero':'Positive';
  if (type==='solvency') return 'Review insurer capital adequacy';
  if (type==='persistency') return 'Review policy retention';
  if (type==='interest') return v<1?'Below 1x interest cover':'Check debt servicing';
  if (type==='liquidity') return v<1?'Below 1x liquidity':'Check liquidity needs';
  return 'Compare leverage';
}
function check(o,title,value,meaning) {
  return {id:'research_'+o.key,title,headlineValue:value,score:null,status:'ok',hasData:true,
    evidenceBasis:'company_research',statusLabel:o.filed?'Reported figure':'Provider observation',
    period:o.period,asOf:o.asOf,source:o.source,sourceUrl:o.sourceUrl,
    plainMeaning:[o.period ? o.basis+' ended '+o.period : o.basis,o.source+(o.filed?' · published ':' · retrieved ')+o.asOf,o.calculation,meaning].filter(Boolean).join(' · ')};
}

export function buildCompanyResearch(stock, model) {
  const result={finance:[],value:[]};
  if (!resolvedIssuer(stock) || model==='fund_or_trust' || stock?.isSampleData) return result;
  const insurer=model==='insurer' ? [['premium_growth_pct','Premium growth','%','profit'],['vnb_margin_pct','VNB margin','%','profit'],['persistency_pct','Persistency','%','persistency'],['solvency_ratio','Solvency ratio','x','solvency']] : [];
  const defs=[...insurer,...ANY_BUSINESS,...(OPERATING_MODELS.has(model)?OPERATING:[])];
  for (const [key,title,unit,type] of defs) {
    const aliases={vnb_margin_pct:['vnb_margin'],persistency_pct:['persistency'],solvency_ratio:['solvency']};
    const o=[key,...(aliases[key]||[])].map(k=>currentCompanyObservation(stock,k)).find(Boolean);
    if (!o || (['debt','liquidity'].includes(type) && o.value<0)) continue;
    result.finance.push({...check(o,title,money(o.value)+unit,signal(o.value,type)+'. Review company and sector context before drawing a quality conclusion.'),signal:signal(o.value,type)});
  }
  // Multiples below are issuer/provider observations. For dual-listed stocks
  // they may come from the other venue, so they are not execution-price ratios.
  const eps=currentCompanyObservation(stock,'eps_ttm');
  const income=currentCompanyObservation(stock,'net_income');
  const book=currentMarketContext(stock,'pb');
  const pe=currentMarketContext(stock,'pe');
  const trailing=currentMarketContext(stock,'trailing_pe');
  const forward=currentMarketContext(stock,'forward_pe');
  // Annual/unspecified income is not interchangeable with trailing earnings.
  // A reported loss alone must not invalidate a positive trailing/provider multiple.
  const loss=eps ? eps.value<=0 : income && income.value<=0 && !(trailing?.value>0 || pe?.value>0);
  const ev=currentMarketContext(stock,'ev_ebitda');
  const pev=['pev','p_ev','price_to_ev'].map(k=>currentCompanyObservation(stock,k)).find(Boolean);
  const add=(o,title,meaning)=>{if(o && o.value>0) result.value.push(check(o,title,money(o.value)+'x',meaning));};
  const context='Issuer/provider multiple; venue and price time may differ from the selected quote. Compare on the same basis. No valuation score inferred.';
  if (loss) {
    const o=eps && eps.value<=0?eps:income;
    result.value.push(check(o,'Earnings basis','P/E not meaningful', 'Non-positive '+(o.key==='eps_ttm'?'trailing EPS':'reported net income')+'. Review profitability and asset valuation.'));
  }
  if (model==='insurer') add(pev,'P/EV',context);
  if (!['bank','nbfc','insurer'].includes(model) && !loss) {
    if (trailing) add(trailing,'Trailing P/E',context);
    else add(pe,'Provider P/E',context+' Trailing or forward basis may be unconfirmed on older snapshots.');
    add(forward,'Forward P/E',context+' Forecast-based, not trailing earnings.');
  }
  // Book multiple is useful context even for an insurer; it does not replace P/EV.
  add(book,'P/B',context+(model==='insurer'?' P/EV remains the sector-specific measure.':''));
  const bookValue=currentCompanyObservation(stock,'bookValue') || currentCompanyObservation(stock,'book_value_per_share');
  if (bookValue && bookValue.value<=0 && !(book?.value>0)) result.value.push(check(bookValue,'Book value basis','P/B not meaningful','Non-positive reported book value per share. Review balance-sheet solvency.'));
  if (OPERATING_MODELS.has(model)) add(ev,'EV/EBITDA',context);
  return result;
}
