import { describe, expect, it } from 'vitest';
import { portfolioForecast } from '../deepAnalysisForecast.js';

describe('portfolioForecast', () => {
  it('uses the median target, or the mean when no median exists, and keeps uncovered holdings at today’s value', () => {
    const forecast = portfolioForecast({
      holdings: [
        { symbol: 'HDFCBANK', quantity: 100, price: 860, value: 86000 },
        { symbol: 'INFY', quantity: 10, price: 1600, value: 16000 },
        { symbol: 'NOTARGET', quantity: 5, price: 100, value: 500 },
      ],
      briefsBySymbol: {
        HDFCBANK: { symbol: 'HDFCBANK', median: '955', target: '973' },
        INFY: { symbol: 'INFY', target: '1800' },
      },
    });

    expect(forecast.currentValue).toBe(102500);
    expect(forecast.forecastValue).toBe(114000);
    expect(forecast.changePct).toBeCloseTo(11.2195, 3);
    expect(forecast.coveredCount).toBe(2);
    expect(forecast.totalCount).toBe(3);
    expect(forecast.coveredWeightPct).toBeCloseTo(99.5122, 3);
    expect(forecast.ready).toBe(true);
  });

  it('returns an unready forecast when no holding has a published target', () => {
    const forecast = portfolioForecast({
      holdings: [{ symbol: 'HDFCBANK', quantity: 100, price: 860, value: 86000 }],
      briefsBySymbol: {},
    });

    expect(forecast.ready).toBe(false);
    expect(forecast.coveredCount).toBe(0);
    expect(forecast.totalCount).toBe(1);
    expect(forecast.currentValue).toBe(86000);
  });
});
