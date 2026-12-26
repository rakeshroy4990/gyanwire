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

  it('loads published targets in batches of five and builds the portfolio forecast', async () => {
    fetchHoldingBrief.mockImplementation(async (symbols) => ({
      holdings: symbols.map((symbol) => ({
        symbol,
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

    expect(fetchHoldingBrief).toHaveBeenCalledTimes(2);
    expect(fetchHoldingBrief.mock.calls[0][0]).toHaveLength(5);
    expect(fetchHoldingBrief.mock.calls[1][0]).toEqual(['EEE']);
    expect(state.forecast.value.ready).toBe(true);
    expect(state.forecast.value.coveredCount).toBe(6);
    expect(state.forecast.value.forecastValue).toBe(100 * 955 + 5 * 10 * 110);
  });

  it('retries a failed brief batch and still covers later symbols', async () => {
    fetchHoldingBrief
      .mockResolvedValueOnce({
        holdings: [
          { symbol: 'HDFCBANK', median: '955', target: '973' },
          { symbol: 'AAA', median: '110', target: '120' },
          { symbol: 'BBB', median: '110', target: '120' },
          { symbol: 'CCC', median: '110', target: '120' },
          { symbol: 'DDD', median: '110', target: '120' },
        ],
      })
      .mockRejectedValueOnce(new Error('Too many requests.'))
      .mockResolvedValueOnce({
        holdings: [{ symbol: 'EEE', median: '110', target: '120' }],
      });

    const state = usePortfolioForecast();
    await state.load([
      { symbol: 'HDFCBANK', quantity: 100, price: 860, value: 86000 },
      { symbol: 'AAA', quantity: 10, price: 100, value: 1000 },
      { symbol: 'BBB', quantity: 10, price: 100, value: 1000 },
      { symbol: 'CCC', quantity: 10, price: 100, value: 1000 },
      { symbol: 'DDD', quantity: 10, price: 100, value: 1000 },
      { symbol: 'EEE', quantity: 10, price: 100, value: 1000 },
    ]);

    expect(fetchHoldingBrief).toHaveBeenCalledTimes(3);
    expect(state.forecast.value.coveredCount).toBe(6);
    expect(state.error.value).toBe('');
  });
});
