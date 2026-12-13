import { describe, expect, it } from 'vitest';
import { measurePortfolio } from '../metrics.js';
import { dividendEstimate } from '../stress.js';

describe('dividendEstimate missing yields', () => {
  it('lists holdings with no yield, largest amount invested first', () => {
    const book = measurePortfolio([
      { symbol: 'PAYS', quantity: 1, lastPrice: 100, averagePrice: 100, dividendYield: 0.02, name: 'Pays' },
      { symbol: 'BIG', quantity: 10, lastPrice: 50, averagePrice: 40, name: 'Big Co' },
      { symbol: 'SMALL', quantity: 1, lastPrice: 900, averagePrice: 50, name: 'Small Co' },
      { symbol: 'NONE', quantity: 1, lastPrice: 2000, name: 'No Cost' },
    ]);
    const estimate = dividendEstimate(book);
    expect(estimate.skipped).toBe(3);
    expect(estimate.missing.map((row) => row.symbol)).toEqual(['BIG', 'SMALL', 'NONE']);
    expect(estimate.missing[0]).toMatchObject({
      symbol: 'BIG',
      name: 'Big Co',
      invested: 400,
      value: 500,
    });
    expect(estimate.missing[1].invested).toBe(50);
    expect(estimate.missing[2].invested).toBeNull();
    expect(estimate.yearly).toBe(2);
    expect(estimate.monthly).toBeCloseTo(2 / 12);
    expect(estimate.invested).toBe(550);
    expect(estimate.yieldOnInvested).toBeCloseTo(2 / 550);
    const stable = measurePortfolio([
      { symbol: 'INFY', quantity: 10, lastPrice: 2000, averagePrice: 1000, dividendYield: 0.05, dividendPerShare: 18 },
    ]);
    expect(dividendEstimate(stable).yearly).toBe(180);
    expect(estimate.payers).toEqual([
      expect.objectContaining({
        symbol: 'PAYS',
        yearly: 2,
        share: 1,
        onInvested: 0.02,
      }),
    ]);
  });
});
