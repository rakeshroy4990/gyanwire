/** @typedef {string} ISODate */

/**
 * @typedef {object} Fundamentals
 * @property {ISODate} asOf
 * @property {string} source
 * @property {string} sector
 * @property {boolean} isFinancial
 * @property {number} price
 * @property {number|null} eps_ttm
 * @property {number|null} bookValue
 * @property {number|null} pe
 * @property {number|null} pb
 * @property {number|null} roe
 * @property {number|null} roce
 * @property {number|null} roa
 * @property {number|null} pe_median_5y
 * @property {number|null} pe_median_10y
 * @property {number|null} pb_median_5y
 * @property {number|null} sector_pe_median
 * @property {number|null} sales_cagr_5y
 * @property {number|null} profit_cagr_5y
 * @property {number|null} debt_to_equity
 * @property {number|null} interest_coverage
 * @property {number|null} cfo_to_pat_3y
 * @property {number|null} loss_years_5y
 * @property {number|null} promoter_holding
 * @property {number|null} promoter_holding_change_1y
 * @property {number|null} promoter_pledge
 * @property {number|null} gnpa
 * @property {number|null} nim
 */

/**
 * @typedef {object} PriceBar
 * @property {ISODate} date
 * @property {number} open
 * @property {number} high
 * @property {number} low
 * @property {number} close
 * @property {number} volume
 */

/**
 * @typedef {object} Provider
 * @property {(symbol: string) => Promise<Fundamentals>} getFundamentals
 * @property {(symbol: string, days: number) => Promise<PriceBar[]>} getPrices
 * @property {(days: number) => Promise<PriceBar[]>} getIndexPrices
 */

export class ProviderError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'ProviderError';
    this.cause = cause;
  }
}

export async function withRetries(fn, {
  timeoutMs = 10_000,
  retries = 2,
  backoffMs = 400,
} = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await Promise.race([
        fn(),
        new Promise((_, reject) => {
          setTimeout(() => reject(new ProviderError('Provider timed out')), timeoutMs);
        }),
      ]);
    } catch (error) {
      lastError = error instanceof ProviderError ? error : new ProviderError(error?.message || 'Provider failed', error);
      if (attempt === retries) break;
      await new Promise((resolve) => setTimeout(resolve, backoffMs * (2 ** attempt)));
    }
  }
  throw lastError;
}
