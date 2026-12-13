import { apiUrl } from '../../services/apiBase.js';
import { cacheGet, cacheSet, pricesTtlMs } from './cache.js';
import { ProviderError, withRetries } from './types.js';

function yahooSymbol(symbol) {
  const s = String(symbol || '').trim().toUpperCase();
  if (!s) throw new ProviderError('Missing symbol');
  if (s.includes('.') || s.startsWith('^')) return s;
  return `${s}.NS`;
}

async function fetchChart(symbol, days) {
  const params = new URLSearchParams({
    symbol,
    days: String(days),
  });
  // Browser cannot call Yahoo directly (CORS). Proxy via gyanwire-server.
  const res = await fetch(apiUrl(`/api/stocks/chart?${params}`), {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    throw new ProviderError(payload.message || `Chart proxy HTTP ${res.status}`);
  }
  const bars = payload?.data?.bars;
  if (!Array.isArray(bars) || !bars.length) {
    throw new ProviderError('Yahoo chart empty');
  }
  const mapped = bars.map((bar) => ({
    date: String(bar.date),
    open: Number(bar.open),
    high: Number(bar.high),
    low: Number(bar.low),
    close: Number(bar.close),
    volume: Number(bar.volume ?? 0),
  }));
  if (payload.data.fromCache === true) mapped.fromCache = true;
  return mapped;
}

export function sliceBars(bars, days) {
  const sliced = bars.slice(-days);
  if (bars?.fromCache) sliced.fromCache = true;
  return sliced;
}

/**
 * Yahoo Finance price history via backend proxy (no browser CORS).
 * @returns {Pick<import('./types.js').Provider, 'getPrices' | 'getIndexPrices'>}
 */
export function createYahooProvider() {
  return {
    async getPrices(symbol, days = 260) {
      const key = yahooSymbol(symbol);
      const cached = cacheGet('yahoo-prices', key);
      if (cached) return sliceBars(cached, days);
      const bars = await withRetries(() => fetchChart(key, days));
      return cacheSet('yahoo-prices', key, bars, pricesTtlMs());
    },
    async getIndexPrices(days = 260) {
      const key = '^NSEI';
      const cached = cacheGet('yahoo-index', key);
      if (cached) return sliceBars(cached, days);
      const bars = await withRetries(() => fetchChart(key, days));
      return cacheSet('yahoo-index', key, bars, pricesTtlMs());
    },
  };
}
