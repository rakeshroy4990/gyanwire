import { apiUrl } from './apiBase.js';

async function send(path, options = {}) {
  const res = await fetch(apiUrl(path), {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    const error = new Error(payload.message || 'Analytics request failed.');
    error.status = res.status;
    error.code = payload.errorCode;
    throw error;
  }
  return payload.data !== undefined ? payload.data : payload;
}

export function fetchAnalyticsConfig() {
  return send('/api/analytics/config');
}

export function fetchAvailableSymbols() {
  return send('/api/analytics/symbols');
}

export function resolveAnalyticsSymbol(query, signal) {
  const q = new URLSearchParams({ q: String(query || '') });
  return send(`/api/analytics/symbols/resolve?${q.toString()}`, { signal });
}

export const fetchHistoryStatus = () => send('/api/analytics/history/status');

export function fetchStock10YAnalytics(symbol, years = 10, listing = null, signal) {
  const q = new URLSearchParams({ years: String(years) });
  if (listing?.listingId) q.set('listingId', listing.listingId);
  if (listing?.exchange) q.set('exchange', listing.exchange);
  return send(`/api/analytics/stocks/${encodeURIComponent(symbol)}/10y?${q.toString()}`, { signal });
}

export function fetchCurrentStockQuote(symbol, listing = null) {
  const q = new URLSearchParams();
  if (listing?.listingId) q.set('listingId', listing.listingId);
  if (listing?.exchange) q.set('exchange', listing.exchange);
  return send(`/api/analytics/stocks/${encodeURIComponent(symbol)}/current-quote?${q}`, { cache: 'no-store' });
}

export function fetchSavedStockPeers(symbols, years, selectedSymbol = null, sector = null, listingId = null, signal) {
  const q = new URLSearchParams({ symbols: symbols.join(','), years: String(years) });
  if (selectedSymbol) q.set('selectedSymbol', selectedSymbol);
  if (listingId) q.set('listingId', listingId);
  if (sector) q.set('sector', sector);
  return send(`/api/analytics/stocks/peers?${q}`, { signal, cache: 'no-store' });
}

export function fetchSectorAggregation() {
  return send('/api/analytics/aggregations/sectors');
}

export function runStockScreener(criteria = {}) {
  return send('/api/analytics/screener', {
    method: 'POST',
    body: JSON.stringify(criteria),
  });
}

export function fetchGyanwireRecommendations(riskStyle = 'balanced', options = {}) {
  const q = new URLSearchParams({riskStyle: riskStyle || 'balanced'});
  if (options.limit) q.set('limit', String(options.limit));
  if (options.exclude?.length) q.set('exclude', options.exclude.join(','));
  return send(`/api/analytics/recommendations?${q}`);
}

export function fetchDailyQuantReport(date = '') {
  const suffix = date ? `?date=${encodeURIComponent(date)}` : '';
  return send(`/api/analytics/reports/daily${suffix}`);
}

export function runQuantBacktest(payload = {}) {
  return send('/api/analytics/backtest/run', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function runDemoBacktest(payload = {}) {
  return send('/api/analytics/backtest/sandbox', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchMultiFactorScoreboard(asOfDate = '') {
  const suffix = asOfDate ? `?asOfDate=${encodeURIComponent(asOfDate)}` : '';
  return send(`/api/analytics/signals/scoreboard${suffix}`);
}

export function askQuantRag(question, symbol = '') {
  return send('/api/analytics/rag/query', {
    method: 'POST',
    body: JSON.stringify({ question, symbol }),
  });
}

export function generateDeepAnalysisMemo(symbol, question = '') {
  return send('/api/analytics/deep-memo', {
    method: 'POST',
    body: JSON.stringify({ symbol, question }),
  });
}

export function fetchSignalLedger(limit = 50) {
  return send(`/api/analytics/ledger?limit=${encodeURIComponent(limit)}`);
}

export function fetchTaxLotDiagnostics() {
  return send('/api/analytics/tax-lots');
}

export function fetchPrivacyConsent() {
  return send('/api/analytics/privacy/consent');
}

export function updatePrivacyConsent(analyticsConsent, llmHoldingsConsent) {
  return send('/api/analytics/privacy/consent', {
    method: 'POST',
    body: JSON.stringify({ analyticsConsent, llmHoldingsConsent }),
  });
}

export function requestDpdpErasure() {
  return send('/api/analytics/privacy/erase', { method: 'DELETE' });
}


export function fetchPortfolioDirectory(symbols) {
  return send('/api/analytics/portfolio/directory', {
    method: 'POST', body: JSON.stringify({ symbols }),
  });
}
