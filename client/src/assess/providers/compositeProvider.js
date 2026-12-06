import { createBackendFundamentalsProvider } from './backendFundamentalsProvider.js';
import { createBharatStockProvider } from './bharatStockProvider.js';
import { createYahooProvider } from './yahooProvider.js';

function bharatConfigured() {
  const key = import.meta.env?.VITE_BHARATSTOCK_API_KEY || '';
  const base = import.meta.env?.VITE_BHARATSTOCK_API_BASE || '';
  return Boolean(key && base);
}

/**
 * Fundamentals: BharatStock when configured, else Tickertape via backend.
 * Prices: Yahoo via backend proxy.
 * Swap providers by changing the factory imports in index.js.
 * @returns {import('./types.js').Provider}
 */
export function createCompositeProvider({
  fundamentalsProvider = bharatConfigured()
    ? createBharatStockProvider()
    : createBackendFundamentalsProvider(),
  pricesProvider = createYahooProvider(),
} = {}) {
  return {
    getFundamentals: (symbol) => fundamentalsProvider.getFundamentals(symbol),
    getPrices: (symbol, days) => pricesProvider.getPrices(symbol, days),
    getIndexPrices: (days) => pricesProvider.getIndexPrices(days),
  };
}
