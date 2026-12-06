import { ProviderError } from './types.js';

function bars(count, start = 100, step = 0.2) {
  const out = [];
  let price = start;
  const day = new Date(Date.UTC(2024, 0, 1));
  for (let i = 0; i < count; i += 1) {
    price += step;
    const close = Math.round(price * 100) / 100;
    out.push({
      date: day.toISOString().slice(0, 10),
      open: close,
      high: close * 1.01,
      low: close * 0.99,
      close,
      volume: 1_000_000,
    });
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
}

/**
 * Deterministic provider for tests and offline UI.
 * @returns {import('./types.js').Provider}
 */
export function createMockProvider({
  fundamentals = null,
  prices = null,
  indexPrices = null,
  failFundamentals = false,
  failPrices = false,
} = {}) {
  return {
    async getFundamentals(symbol) {
      if (failFundamentals) throw new ProviderError(`mock fundamentals failed for ${symbol}`);
      if (fundamentals) return { ...fundamentals, source: fundamentals.source || 'mock' };
      return {
        asOf: '2026-12-01',
        source: 'mock',
        sector: 'Private banks',
        isFinancial: true,
        price: 862.55,
        eps_ttm: 40,
        bookValue: 500,
        pe: 21,
        pb: 1.7,
        roe: 16,
        roce: null,
        roa: 1.2,
        pe_median_5y: 22,
        pe_median_10y: 20,
        pb_median_5y: 1.8,
        sector_pe_median: 18,
        sales_cagr_5y: 12,
        profit_cagr_5y: 14,
        debt_to_equity: null,
        interest_coverage: null,
        cfo_to_pat_3y: null,
        loss_years_5y: 0,
        promoter_holding: 25,
        promoter_holding_change_1y: 0,
        promoter_pledge: 0,
        gnpa: 1.2,
        nim: 3.5,
      };
    },
    async getPrices(symbol, days) {
      if (failPrices) throw new ProviderError(`mock prices failed for ${symbol}`);
      if (prices) return prices.slice(-days);
      return bars(Math.max(days, 250), 700, 0.4);
    },
    async getIndexPrices(days) {
      if (indexPrices) return indexPrices.slice(-days);
      return bars(Math.max(days, 250), 20_000, 5);
    },
  };
}
