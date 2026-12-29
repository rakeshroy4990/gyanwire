import { currentWebQuote } from './deepAnalysisStockInput.js';

const DAY = 86400000;
const MIN_OBSERVATIONS = 200;
const MAX_GAP_DAYS = 10;
const MAX_END_LAG_DAYS = 7;
const MAX_START_LAG_DAYS = 7;
// A UI reliability guard, not a forecast bound or a cap on actual returns.
// Extrapolation outside a half-to-double price range is too unstable to headline.
export function extremeTrend(pct) {
  return Number.isFinite(pct) && (pct > 100 || pct < -50);
}

function dayOf(value) {
  const date = String(value ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date ? ms : null;
}

function positive(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

const dateLabel = ms => new Date(ms).toISOString().slice(0, 10);
const pct = value => (value < 0 ? '−' : value > 0 ? '+' : '') + Math.abs(value).toFixed(1) + '%';
const rupees = value => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 2,
}).format(value);

/**
 * Independent price-history context and conditional trend projection. Uses only split-adjusted
 * closes, never raw archive prices, dividends, or an undated analyst estimate.
 * A one-standard-deviation log-return stress is an illustration, not a
 * probability band, forecast, valuation or trading recommendation.
 */
export function historicalOutlook({ stock, symbol, exchange, isin, listingId } = {}) {
  if (!stock?.found || !symbol || stock.symbol !== symbol
      || (exchange && stock.exchange !== exchange)
      || (isin && stock.isin !== isin)
      || (listingId && String(stock.listingId) !== String(listingId))
      || stock.provenance?.origin !== 'VERIFIED_MARKET'
      || !stock.marketSession?.asOf
      || ['SUSPENDED', 'DELISTED'].includes(stock.status)
      || /^DUCKDB_LAKE$/i.test(stock.source || '')
      || (stock.coverage && (stock.coverage.basis !== 'TOTAL_RETURN' || stock.coverage.missingArchives !== 0))) return null;

  const completed = dayOf(stock.marketSession.latestCompletedSession);
  const asOf = dayOf(stock.marketSession.asOf);
  if (completed == null || asOf == null || completed > asOf) return null;

  const byDate = new Map();
  for (const row of Array.isArray(stock.recentSeries) ? stock.recentSeries : []) {
    const day = dayOf(row.trade_date);
    if (day == null) return null;
    if (day > completed) continue; // no partially traded session in the sample
    const close = positive(row.split_adj_close);
    if (close == null || (byDate.has(day) && byDate.get(day) !== close)) return null;
    byDate.set(day, close);
  }
  const all = [...byDate].sort((a, b) => a[0] - b[0]);
  if (!all.length) return null;
  const [end, last] = all.at(-1);
  if (completed - end > MAX_END_LAG_DAYS * DAY) return null;
  const target = end - 365 * DAY;
  // Use the closest session on/before the 365-day boundary, or the first
  // available session after it when within the explicit holiday tolerance.
  const first = all.findLast(row => row[0] <= target) ?? all[0];
  if (Math.abs(first[0] - target) > MAX_START_LAG_DAYS * DAY) return null;
  const window = all.filter(row => row[0] >= first[0]);
  if (window.length < MIN_OBSERVATIONS) return null;
  const logs = [];
  for (let i = 1; i < window.length; i++) {
    if (window[i][0] - window[i - 1][0] > MAX_GAP_DAYS * DAY) return null;
    logs.push(Math.log(window[i][1] / window[i - 1][1]));
  }
  if (logs.some(v => !Number.isFinite(v))) return null;
  const mean = logs.reduce((sum, v) => sum + v, 0) / logs.length;
  const sigma = Math.sqrt(logs.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (logs.length - 1) * 252);
  const closes = window.map(row => row[1]);
  const priceReturn = 100 * (last / first[1] - 1);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  if (![sigma, priceReturn].every(Number.isFinite)) return null;
  const quote = currentWebQuote(stock, exchange);
  // Only the separate, current web quote may anchor a rupee stress illustration.
  const downside = quote ? quote.price * Math.exp(-sigma) : null;
  const upside = quote ? quote.price * Math.exp(sigma) : null;
  const scenario = quote && sigma > 0 && positive(downside) && positive(upside)
    ? {
        current: rupees(quote.price), quoteSession: quote.session, quoteSource: quote.source,
        lower: rupees(downside), lowerChange: pct(100 * Math.expm1(-sigma)),
        upper: rupees(upside), upperChange: pct(100 * Math.expm1(sigma)),
      } : null;
  // Fit log(price) against elapsed years across all observations, rather
  // than letting two endpoint prices alone determine the projected trend.
  // This is a conditional continuation model, not a calibrated prediction.
  const points = window.map(([date, close]) => [(date - first[0]) / (365 * DAY), Math.log(close)]);
  const meanX = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const meanY = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  const varianceX = points.reduce((sum, [x]) => sum + (x - meanX) ** 2, 0);
  const slope = points.reduce((sum, [x, y]) => sum + (x - meanX) * (y - meanY), 0) / varianceX;
  const annualTrendPct = 100 * Math.expm1(slope);
  const projectedPrice = quote ? quote.price * Math.exp(slope) : null;
  const trendSuppressed = Boolean(quote && extremeTrend(annualTrendPct));
  const trend = quote && !trendSuppressed && Number.isFinite(annualTrendPct) && positive(projectedPrice)
    ? { pct: annualTrendPct, projectedPrice, currentPrice: quote.price }
    : null;
  return {
    symbol,
    start: dateLabel(first[0]), end: dateLabel(end), observations: window.length,
    priceReturn: pct(priceReturn), annualizedVolatility: (sigma * 100).toFixed(1) + '%',
    closeRange: rupees(min) + ' – ' + rupees(max),
    historySource: stock.provenance.provider || stock.source,
    scenario,
    trend,
    trendSuppressed,
    methodology: 'One annualized standard deviation of daily log price changes, applied to the latest web quote with zero assumed drift. Illustrative stress levels only; not predicted prices or probability bounds.',
  };
}
