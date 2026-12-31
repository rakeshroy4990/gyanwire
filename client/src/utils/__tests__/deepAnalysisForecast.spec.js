import { describe, expect, it } from 'vitest';
import { portfolioForecast } from '../deepAnalysisForecast.js';

describe('portfolioForecast', () => {
  it('uses the median target, or the mean when no median exists, and keeps uncovered holdings at today’s value', () => {
    const forecast = portfolioForecast({
      asOf:'2026-12-31',
      holdings: [
        { symbol: 'HDFCBANK', quantity: 100, price: 860, value: 86000 },
        { symbol: 'INFY', quantity: 10, price: 1600, value: 16000 },
        { symbol: 'NOTARGET', quantity: 5, price: 100, value: 500 },
      ],
      briefsBySymbol: {
        HDFCBANK: { symbol: 'HDFCBANK', median: '955', target: '973', asOf:'2026-12-01', analysts:4 },
        INFY: { symbol: 'INFY', target: '1800', asOf:'2026-12-01', analysts:4 },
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

it('does not use stale, undated, low coverage or wrong-listing targets', () => {
  const holdings = ['A','B','C','D','E'].map(symbol => ({symbol,quantity:1,price:100,value:100,exchange: symbol==='D' ? 'BSE' : 'NSE'}));
  const forecasts = {
    A:{target:200,asOf:'2026-01-01',analysts:4}, B:{target:200,analysts:4},
    C:{target:200,asOf:'2026-12-01',analysts:1}, D:{target:200,asOf:'2026-12-01',analysts:4,exchange:'NSE'},
    E:{target:125,asOf:'2026-12-01',analysts:4},
  };
  expect(portfolioForecast({holdings,briefsBySymbol:forecasts,asOf:'2026-12-31'})).toMatchObject({currentValue:500,forecastValue:525,coveredCount:1,coveredWeightPct:20,changePct:5});
});
