import { describe, expect, it } from 'vitest';
import { analystPriceZones, reviewLevelFromHistory } from '../deepAnalysisZones.js';

const DATED = {
  target: 1100,
  median: 1080,
  low: 900,
  high: 1300,
  analysts: 12,
  notes: [{ date: '2026-11-01' }],
};

describe('Task 6 analyst price zones', () => {
  it('draws no buy, hold, or sell bands when targets are missing', () => {
    const zones = analystPriceZones({
      brief: null,
      price: 1000,
      asOf: '2026-12-26',
    });
    expect(zones.bands).toBeNull();
    expect(zones.add).toBeNull();
    expect(zones.state).toBe('HISTORY_ONLY');
  });

  it('draws no bands when the target date is stale', () => {
    const zones = analystPriceZones({
      brief: { ...DATED, notes: [{ date: '2026-08-06' }] },
      price: 1000,
      asOf: '2026-12-26',
    });
    expect(zones.stale).toBe(true);
    expect(zones.bands).toBeNull();
    expect(zones.state).toBe('HISTORY_ONLY');
  });

  it('shows targets from fewer than 3 analysts and draws no bands', () => {
    const zones = analystPriceZones({
      brief: { ...DATED, analysts: 2 },
      price: 1000,
      asOf: '2026-12-26',
    });
    expect(zones.figures.mean.value).toBe(1100);
    expect(zones.bands).toBeNull();
    expect(zones.state).toBe('HISTORY_ONLY');
  });

  it('uses an add zone from the low to mean/1.10 when the low leaves that room', () => {
    const zones = analystPriceZones({
      brief: DATED,
      price: 950,
      asOf: '2026-12-26',
    });
    expect(DATED.low).toBeLessThanOrEqual(DATED.target / 1.10);
    expect(zones.add).toEqual({ low: 900, high: 1100 / 1.10 });
    expect(zones.hold).toEqual({ low: 1100 / 1.10, high: 1100 });
    expect(zones.state).toBe('ADD');
  });

  it('draws no add zone when the low is already above mean/1.10', () => {
    const brief = { ...DATED, low: 1050 };
    const zones = analystPriceZones({
      brief,
      price: 1060,
      asOf: '2026-12-26',
    });
    expect(brief.low).toBeGreaterThan(brief.target / 1.10);
    expect(zones.add).toBeNull();
    expect(zones.hold).toEqual({ low: 1050, high: 1100 });
    expect(zones.state).toBe('HOLD');
  });

  it('asks for a recheck below the low and a valuation review above the mean', () => {
    const below = analystPriceZones({ brief: DATED, price: 850, asOf: '2026-12-26' });
    const above = analystPriceZones({ brief: DATED, price: 1150, asOf: '2026-12-26' });
    expect(below.state).toBe('RECHECK');
    expect(above.state).toBe('REVIEW');
  });

  it('says the price is above all analyst targets and offers no add', () => {
    const zones = analystPriceZones({
      brief: DATED,
      price: 1400,
      asOf: '2026-12-26',
    });
    expect(zones.state).toBe('ABOVE_ALL');
    expect(zones.label).toBe('Above all analyst targets');
    expect(zones.add).toBeNull();
  });

  it('hides every add prompt when the holding is over the size cap', () => {
    const zones = analystPriceZones({
      brief: DATED,
      price: 950,
      asOf: '2026-12-26',
      overCap: true,
    });
    expect(zones.add).toBeNull();
    expect(zones.hideAdd).toBe(true);
    expect(zones.state).not.toBe('ADD');
  });

  it('shows low, median, mean, and high as percent from today, with count and date', () => {
    const zones = analystPriceZones({
      brief: DATED,
      price: 1000,
      asOf: '2026-12-26',
    });
    expect(zones.asOf).toBe('2026-11-01');
    expect(zones.analystCount).toBe(12);
    expect(zones.figures.low.pctFromToday).toBeCloseTo(-10, 5);
    expect(zones.figures.median.pctFromToday).toBeCloseTo(8, 5);
    expect(zones.figures.mean.pctFromToday).toBeCloseTo(10, 5);
    expect(zones.figures.high.pctFromToday).toBeCloseTo(30, 5);
  });
});

describe('Task 6 review level', () => {
  it('uses the 1-year low and does not depend on the buy price', () => {
    const level = reviewLevelFromHistory({
      low: 669.2,
      historyYears: 8.7,
      buyPrice: 711.67,
    });
    expect(level.price).toBe(669.2);
    expect(level.label).toBe('1-year low');
    expect(level.price).not.toBe(711.67);
  });

  it('uses the low since listing when history is younger than one year', () => {
    const level = reviewLevelFromHistory({
      low: 80,
      historyYears: 0.4,
      buyPrice: 95,
    });
    expect(level.price).toBe(80);
    expect(level.label).toBe('low since listing');
  });

  it('stays unavailable when the history low is missing', () => {
    expect(reviewLevelFromHistory({ low: null, historyYears: 5 })).toEqual({
      price: null,
      label: 'Not available',
    });
  });
});
