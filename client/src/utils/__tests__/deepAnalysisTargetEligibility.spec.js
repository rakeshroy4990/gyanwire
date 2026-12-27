import { describe, expect, it } from 'vitest';
import { analystPriceZones, evaluateAnalystTargets } from '../deepAnalysisZones.js';
import { stockForecastView } from '../deepAnalysisStockForecast.js';

const asOf = '2026-12-26';
const brief = { symbol: 'FIXTURE', target: 110, median: 108, low: 90, high: 125, analysts: 3, asOf };
const evaluate = overrides => evaluateAnalystTargets({ brief: { ...brief, ...overrides }, asOf });

describe('analyst target eligibility', () => {
  it.each([
    ['2026-09-28', true], ['2026-09-27', true], ['2026-09-26', false],
    ['2026-12-27', false], [null, false], ['2026-02-30', false],
  ])('06-A validates target date %s', (date, eligible) => {
    expect(evaluate({ asOf: date, updatedAt: asOf }).eligible).toBe(eligible);
  });

  it.each([[2, false], [3, true], [3.5, false]])('06-A validates analyst count %s', (analysts, eligible) => {
    expect(evaluate({ analysts }).eligible).toBe(eligible);
  });

  it('06-B suppresses stale forecasts and does not interpret RSI as downside', () => {
    const stale = { ...brief, asOf: '2026-03-12', low: 101 };
    const view = stockForecastView({ symbol: 'FIXTURE', brief: stale, asOf, price: 100, rsi: 29 });
    expect(view).toMatchObject({ status: 'unavailable', risePct: null, fallPct: null, fallLabel: '' });
    expect(analystPriceZones({ brief: stale, asOf, price: 100 }).state).toBe('HISTORY_ONLY');
  });

  it('06-C accepts a verified median or mean for comparison without fabricating a range', () => {
    const medianOnly = evaluate({ target: null, low: null, high: null });
    expect(medianOnly).toMatchObject({ eligible: true, anchor: 108, method: 'median', bandsEligible: false });
    expect(evaluate({ median: null })).toMatchObject({ anchor: 110, method: 'mean' });
    expect(analystPriceZones({ brief: { ...brief, target: null }, asOf, price: 100 }).bands).toBeNull();
  });

  it.each([{ low: 0 }, { low: -5 }, { target: 'forecast ₹110' }, { low: 130 }, { high: 100 }])
    ('06-D excludes invalid values %j', override => {
      expect(evaluate(override).eligible).toBe(false);
    });

  it('06-D a modest expected spread can make the add interval empty', () => {
    expect(analystPriceZones({ brief: { ...brief, low: 105 }, asOf, price: 106 }).add).toBeNull();
  });

  it.each([
    [89.95, 'RECHECK'], [90, 'ADD'], [100, 'ADD'], [100.05, 'HOLD'],
    [110, 'HOLD'], [110.05, 'REVIEW'], [125, 'REVIEW'], [125.05, 'ABOVE_ALL'],
  ])('06-E puts ₹%s in exactly one zone', (price, state) => {
    expect(analystPriceZones({ brief, price, asOf }).state).toBe(state);
  });
});
