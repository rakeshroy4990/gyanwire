import { cacheGet, cacheSet, fundamentalsTtlMs } from './cache.js';
import { ProviderError, withRetries } from './types.js';

function apiKey() {
  return import.meta.env?.VITE_BHARATSTOCK_API_KEY || '';
}

function apiBase() {
  return (import.meta.env?.VITE_BHARATSTOCK_API_BASE || '').replace(/\/$/, '');
}

function nullNum(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapFundamentals(raw, symbol) {
  const sector = String(raw.sector || raw.industry || '').trim();
  const financialHint = /bank|nbfc|insurance|insurer|finance|amc/i.test(sector)
    || raw.isFinancial === true;
  return {
    asOf: String(raw.asOf || raw.as_of || new Date().toISOString().slice(0, 10)).slice(0, 10),
    source: 'bharatstock',
    sector: sector || 'Unknown',
    isFinancial: financialHint,
    price: nullNum(raw.price ?? raw.close) ?? (() => { throw new ProviderError(`No price for ${symbol}`); })(),
    eps_ttm: nullNum(raw.eps_ttm ?? raw.eps),
    bookValue: nullNum(raw.bookValue ?? raw.book_value),
    pe: nullNum(raw.pe),
    pb: nullNum(raw.pb),
    roe: nullNum(raw.roe),
    roce: nullNum(raw.roce),
    roa: nullNum(raw.roa),
    pe_median_5y: nullNum(raw.pe_median_5y),
    pe_median_10y: nullNum(raw.pe_median_10y),
    pb_median_5y: nullNum(raw.pb_median_5y),
    sector_pe_median: nullNum(raw.sector_pe_median),
    sales_cagr_5y: nullNum(raw.sales_cagr_5y),
    profit_cagr_5y: nullNum(raw.profit_cagr_5y),
    debt_to_equity: nullNum(raw.debt_to_equity),
    interest_coverage: nullNum(raw.interest_coverage),
    cfo_to_pat_3y: nullNum(raw.cfo_to_pat_3y),
    loss_years_5y: nullNum(raw.loss_years_5y),
    promoter_holding: nullNum(raw.promoter_holding),
    promoter_holding_change_1y: nullNum(raw.promoter_holding_change_1y),
    promoter_pledge: nullNum(raw.promoter_pledge),
    gnpa: nullNum(raw.gnpa),
    nim: nullNum(raw.nim),
  };
}

/**
 * BharatStock fundamentals adapter. Expects an HTTP API base + key from env.
 * Maps only — no scoring.
 * @returns {Pick<import('./types.js').Provider, 'getFundamentals'>}
 */
export function createBharatStockProvider() {
  return {
    async getFundamentals(symbol) {
      const key = String(symbol || '').trim().toUpperCase();
      if (!key) throw new ProviderError('Missing symbol');
      const cached = cacheGet('bharat-fundamentals', key);
      if (cached) return cached;
      const base = apiBase();
      const token = apiKey();
      if (!base || !token) {
        throw new ProviderError('BharatStock API base or key not configured');
      }
      const fundamentals = await withRetries(async () => {
        const res = await fetch(`${base}/fundamentals/${encodeURIComponent(key)}`, {
          headers: {
            Accept: 'application/json',
            'X-Api-Key': token,
          },
        });
        if (!res.ok) throw new ProviderError(`BharatStock HTTP ${res.status}`);
        const json = await res.json();
        return mapFundamentals(json?.data || json, key);
      });
      return cacheSet('bharat-fundamentals', key, fundamentals, fundamentalsTtlMs());
    },
  };
}
