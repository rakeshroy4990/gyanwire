import { currentCompanyObservation, currentMarketContext } from './deepAnalysisCompanyResearch.js';
import { stockForecastHeadline } from './deepAnalysisStockForecast.js';

const num = v => v == null || typeof v === 'boolean' || String(v).trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v);
const positive = v => num(v) > 0 ? num(v) : null;
const money = (v, hidden) => hidden ? '₹••••' : new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',maximumFractionDigits:2}).format(v);
const pct = (v, hidden) => hidden ? '••••%' : `${v.toFixed(2)}%`;
const norm = v => String(v || '').trim().toUpperCase();

// Exact instrument matching only. Do not use fuzzy name search for personal amounts.
export function holdingForAnalysis(stock, portfolio) {
  if (!stock?.symbol || !portfolio?.bySymbol || portfolio.identityConflicts?.includes(norm(stock.symbol))) return null;
  const h = portfolio.bySymbol[norm(stock.symbol)];
  if (!h || !positive(h.quantity)) return null;
  if (h.isin && stock.isin && norm(h.isin)!==norm(stock.isin)) return null;
  if (stock.exchange && norm(h.exchange)!==norm(stock.exchange)) return null;
  return h;
}

export function dividendProviderSymbol(stock) {
  if (stock?.exchange === 'NSE' && stock.symbol) return `${stock.symbol}.NS`;
  if (stock?.exchange === 'BSE' && /^\d+$/.test(String(stock.bseCode || ''))) return `${stock.bseCode}.BO`;
  return '';
}

// Separate display-only position context from ratings, recommendations and company metrics.
export function buildPortfolioImpact({stock, availability, holding, portfolio, growth, forecast, dividend, peerStocks, hidden, plan}) {
  if (!availability?.identified || plan?.isSampleData || !positive(holding?.quantity)) return null;
  const q = positive(holding.quantity);
  const price = positive(availability.quote?.price);
  const avg = positive(holding.averagePrice);
  const cost = avg == null ? null : avg*q;
  const value = price == null ? null : price*q;
  const brokerWeight = num(holding.weightPct);
  const m = v => money(v, hidden);
  const p = v => pct(v, hidden);
  const exposure = value != null ? `Current position ${m(value)}` : cost != null ? `Invested ${m(cost)} · current quote unavailable` : 'Current position value unavailable';
  const rows = {};
  const set = (id, headline, detail) => { rows[id] = {headline, detail}; };
  const eps = availability.issuer && norm(stock.fundamentals?.financial_currency || 'INR') === 'INR' ? currentCompanyObservation(stock,'eps_ttm') : null;
  const epsGrowth = growth?.rows?.find(r=>r.id==='eps')?.primary;
  // EPS growth describes the change in earnings per share, not the holding's market return.
  const annualGrowth = epsGrowth?.basis === 'annual_statement' && epsGrowth.value >= -100 && epsGrowth.value <= 100 && eps?.value > 0;
  set('growth', annualGrowth ? `Earnings growth illustration ${m(eps.value*q*epsGrowth.value/100)}` : exposure,
    annualGrowth ? `Current trailing earnings attributable to your shares × historical annual EPS growth (${epsGrowth.period}, ${epsGrowth.source}). Illustration if the growth rate repeats; not a forecast, cash income or share-price return.` : 'Business growth does not translate directly into portfolio gains; a meaningful annual EPS growth rate and positive trailing EPS are needed for an earnings illustration.');
  set('finance', eps ? `Earnings attributable to your shares: ${m(eps.value*q)}` : exposure,
    eps ? `Reported trailing EPS × current shares (${eps.period}, ${eps.source}). Accounting earnings, not cash paid to you.` : 'Margins, leverage and solvency are company-level measures; cash income cannot be inferred from them.');
  const gain = value != null && cost != null ? value-cost : null;
  set('value', gain != null ? `Unrealized P&L ${m(gain)} (${p(100*gain/cost)})` : exposure,
    `Current quote × shares less average purchase price × shares, before costs and tax.${eps && avg ? ` Trailing earnings yield on purchase cost: ${p(100*eps.value/avg)} (accounting earnings, not dividend yield).` : ''} Your purchase price does not determine company fair value.`);
  const dd = num(stock?.maxDrawdownPct);
  const risk = !availability.restricted && !availability.inactive && value != null && dd != null && dd <= 0 && dd >= -100;
  set('price', risk ? `Repeat drawdown impact ${m(value*dd/100)}` : exposure,
    risk ? `Illustration: applying the observed ${Math.abs(dd).toFixed(1)}% historical drawdown to your current position. Not a predicted loss or maximum loss.` : 'No reliable drawdown illustration without eligible price history and a current quote.');
  const directHeld = new Map();
  for (const peer of peerStocks || []) {
    if (peer.relatedPeer || !peer.isin || norm(peer.isin) === norm(stock.isin) || !stock.peerClassification?.group || peer.peerClassification?.group !== stock.peerClassification.group || peer.peerClassification?.industry !== stock.peerClassification.industry) continue;
    const match = holdingForAnalysis(peer,portfolio);
    if (match?.isin && norm(match.isin)===norm(peer.isin)) directHeld.set(peer.isin,match);
  }
  set('standing', brokerWeight != null ? `Portfolio weight ${p(brokerWeight)}${directHeld.size ? ` · ${directHeld.size} direct peer holding(s)` : ''}` : exposure,
    directHeld.size ? `Also held: ${[...directHeld.values()].map(h=>h.symbol).join(', ')}. Weight uses the broker snapshot; peer ranking measures company performance, not position size.` : 'Portfolio weight uses the broker snapshot. Peer standings do not change with the number of shares held.');
  const outlook = stockForecastHeadline(forecast);
  if (outlook && value != null && !availability.inactive && Number.isFinite(outlook.pct) && outlook.pct >= -100) {
    const change = value*outlook.pct/100;
    set('outlook', `Projected position ${m(value+change)} · Change ${m(change)}`, `${outlook.basis}; same current share quantity, price change only, before tax and dividends. Not a guaranteed return.`);
  } else set('outlook', exposure, 'No position forecast without an eligible outlook and a current quote.');
  const data = dividend?.data;
  const dps = num(data?.dividendPerShare);
  const expected = dividendProviderSymbol(stock);
  const trailing = dividend?.status==='ready' && expected && data?.providerSymbol===expected && data?.dividendBasis==='TRAILING_365_DAY_EVENTS' && dps != null && dps>=0;
  const yieldObs = availability.issuer ? currentMarketContext(stock,'dividend_yield_pct') : null;
  if (trailing) {
    const annual = q*dps;
    const currentYield = price == null ? null : dps/price*100;
    const costYield = cost == null ? null : annual/cost*100;
    set('dividend', `Annual run-rate ${m(annual)}${currentYield!=null ? ` · Market yield ${currentYield.toFixed(2)}%` : ''}${costYield!=null ? ` · Yield on cost ${p(costYield)}` : ''}`,
      `Trailing dividend per share ${money(dps,false)} × current shares (${data.windowStart} to ${data.windowEnd}, Yahoo Finance). Gross estimate at the current share count, not actual dividends received or a guaranteed future payout.`);
  } else if (value != null && yieldObs && yieldObs.value >= 0 && yieldObs.value <= 100 && dividend?.status!=='loading') {
    const annual = value*yieldObs.value/100;
    set('dividend', `Indicative annual income ${m(annual)} · ${yieldObs.value.toFixed(2)}% provider yield${cost!=null ? ` · Indicative yield on cost ${p(annual/cost*100)}` : ''}`,
      `Current position × provider-reported yield (${yieldObs.source}, ${yieldObs.asOf}). Not verified trailing 12-month dividends; provider yield may be forward-looking.`);
  } else set('dividend', 'Annual dividend amount unavailable', 'A listing-matched trailing payout is needed. Missing dividend data does not mean zero dividends.');
  return {headline:[`Held ${hidden?'••••':q.toLocaleString('en-IN')} shares`,avg!=null?`Avg ${m(avg)}`:null,cost!=null?`Invested ${m(cost)}`:null,value!=null?`Current ${m(value)}`:null,gain!=null?`P&L ${m(gain)} (${p(100*gain/cost)})`:null,brokerWeight!=null?`Weight ${p(brokerWeight)}`:null].filter(Boolean).join(' · '),rows};
}
