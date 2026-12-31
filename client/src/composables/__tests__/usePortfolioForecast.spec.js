import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/tickertape.service.js', () => ({
  fetchHoldingBrief: vi.fn(),
}));

import { fetchHoldingBrief } from '../../services/tickertape.service.js';
import { usePortfolioForecast } from '../usePortfolioForecast.js';

describe('usePortfolioForecast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads saved targets for the whole small portfolio in one request', async () => {
    fetchHoldingBrief.mockImplementation(async (symbols) => ({
      holdings: symbols.map((symbol) => ({
        symbol, asOf: new Date().toISOString().slice(0,10), analysts: 4,
        median: symbol === 'HDFCBANK' ? '955' : '110',
        target: symbol === 'HDFCBANK' ? '973' : '120',
      })),
    }));

    const state = usePortfolioForecast();
    await state.load([
      { symbol: 'HDFCBANK', quantity: 100, price: 860, value: 86000 },
      { symbol: 'AAA', quantity: 10, price: 100, value: 1000 },
      { symbol: 'BBB', quantity: 10, price: 100, value: 1000 },
      { symbol: 'CCC', quantity: 10, price: 100, value: 1000 },
      { symbol: 'DDD', quantity: 10, price: 100, value: 1000 },
      { symbol: 'EEE', quantity: 10, price: 100, value: 1000 },
    ]);

    expect(fetchHoldingBrief).toHaveBeenCalledTimes(1);
    expect(fetchHoldingBrief.mock.calls[0][0]).toHaveLength(6);
    expect(fetchHoldingBrief.mock.calls[0][1]).toEqual({ cachedOnly: true });
    expect(state.forecast.value.ready).toBe(true);
    expect(state.forecast.value.coveredCount).toBe(6);
    expect(state.forecast.value.forecastValue).toBe(100 * 955 + 5 * 10 * 110);
  });

  it('does not retry a rate-limited portfolio request', async () => {
    fetchHoldingBrief.mockRejectedValueOnce(Object.assign(new Error('Too many requests.'), { status: 429 }));
    const state = usePortfolioForecast();
    await state.load([{ symbol: 'HDFCBANK', quantity: 100, price: 860 }]);
    expect(fetchHoldingBrief).toHaveBeenCalledTimes(1);
    expect(state.forecast.value.ready).toBe(false);
    expect(state.error.value).toBe('Too many requests.');
  });
});
