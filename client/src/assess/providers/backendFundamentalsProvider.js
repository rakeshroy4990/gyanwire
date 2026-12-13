import { apiUrl } from '../../services/apiBase.js';
import { cacheGet, cacheSet, fundamentalsTtlMs } from './cache.js';
import { ProviderError, withRetries } from './types.js';

function nullNum(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapFundamentals(raw) {
  return {
    asOf: String(raw.asOf || new Date().toISOString().slice(0, 10)).slice(0, 10),
    source: String(raw.source || 'tickertape'),
    fromCache: raw.fromCache === true,
    sector: String(raw.sector || 'Unknown'),
    isFinancial: raw.isFinancial === true,
    price: nullNum(raw.price),
    eps_ttm: nullNum(raw.eps_ttm),
    bookValue: nullNum(raw.bookValue),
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
 * Fundamentals via gyanwire-server (Tickertape map). No scoring here.
 */
export function createBackendFundamentalsProvider() {
  return {
    async getFundamentals(symbol) {
      const key = String(symbol || '').trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
      if (!key) throw new ProviderError('Missing symbol');
      const cached = cacheGet('backend-fundamentals', key);
      if (cached) return cached;
      const fundamentals = await withRetries(async () => {
        const res = await fetch(apiUrl(`/api/stocks/fundamentals?symbol=${encodeURIComponent(key)}`), {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || payload.success === false) {
          throw new ProviderError(payload.message || `Fundamentals HTTP ${res.status}`);
        }
        const mapped = mapFundamentals(payload.data || {});
        if (mapped.price == null) throw new ProviderError(`No price for ${key}`);
        return mapped;
      });
      return cacheSet('backend-fundamentals', key, fundamentals, fundamentalsTtlMs());
    },
  };
}
