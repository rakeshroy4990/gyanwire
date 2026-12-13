import { describe, expect, it } from 'vitest';
import {
  consensusLabel,
  normalizeInsight,
  priceFromBars,
  ratingSplit,
  upsidePct,
} from '../spread/stockInsight.js';

describe('priceFromBars', () => {
  it('uses the latest close', () => {
    expect(priceFromBars([
      { date: '2026-12-10', close: 100 },
      { date: '2026-12-11', close: 1927 },
    ])).toEqual({ value: 1927, asOf: '2026-12-11' });
  });

  it('returns null when there is no close', () => {
    expect(priceFromBars([])).toBeNull();
    expect(priceFromBars([{ date: '2026-12-11', close: 0 }])).toBeNull();
  });
});

describe('upsidePct', () => {
  it('computes percent upside', () => {
    expect(upsidePct(100, 112.4)).toBeCloseTo(12.4, 5);
  });

  it('returns null for missing or non-positive price', () => {
    expect(upsidePct(null, 100)).toBeNull();
    expect(upsidePct(100, null)).toBeNull();
    expect(upsidePct(0, 100)).toBeNull();
    expect(upsidePct(-1, 100)).toBeNull();
  });
});

describe('ratingSplit', () => {
  it('returns percentages that sum to ~100', () => {
    const split = ratingSplit({ buy: 50, hold: 30, sell: 20 });
    expect(split.buyPct).toBe(50);
    expect(split.holdPct).toBe(30);
    expect(split.sellPct).toBe(20);
    expect(split.buyPct + split.holdPct + split.sellPct).toBeCloseTo(100, 5);
  });

  it('returns null for zero total or null inputs', () => {
    expect(ratingSplit({ buy: 0, hold: 0, sell: 0 })).toBeNull();
    expect(ratingSplit({ buy: null, hold: null, sell: null })).toBeNull();
    expect(ratingSplit({})).toBeNull();
  });
});

describe('consensusLabel', () => {
  it('picks the largest rating bucket', () => {
    expect(consensusLabel({ buyPct: 60, holdPct: 25, sellPct: 15 })).toBe('Mostly Buy');
    expect(consensusLabel({ buyPct: 20, holdPct: 55, sellPct: 25 })).toBe('Mostly Hold');
    expect(consensusLabel({ buyPct: 10, holdPct: 20, sellPct: 70 })).toBe('Mostly Sell');
  });

  it('returns Mixed when the top two are within 10 points', () => {
    expect(consensusLabel({ buyPct: 40, holdPct: 35, sellPct: 25 })).toBe('Mixed');
  });

  it('returns null with no data', () => {
    expect(consensusLabel(null)).toBeNull();
    expect(consensusLabel({})).toBeNull();
  });
});

describe('normalizeInsight', () => {
  it('maps brief-style ratings and targets without inventing price', () => {
    const insight = normalizeInsight({
      symbol: 'INFY',
      name: 'Infosys Limited',
      sector: 'Information Technology',
      target: '1193',
      high: '1627',
      low: '950',
      analysts: '41',
      ratings: [
        { name: 'Buy', value: '20' },
        { name: 'Hold', value: '15' },
        { name: 'Sell', value: '6' },
      ],
    }, 'INFY');
    expect(insight.price.value).toBeNull();
    expect(insight.analyst.buy).toBe(20);
    expect(insight.analyst.hold).toBe(15);
    expect(insight.analyst.sell).toBe(6);
    expect(insight.analyst.targetMeanInr).toBe(1193);
    expect(insight.sectorGrowth.valuePct).toBeNull();
  });

  it('never throws on bad input', () => {
    expect(() => normalizeInsight(null, 'X')).not.toThrow();
    expect(normalizeInsight(undefined, 'X').symbol).toBe('X');
  });
});
