import { describe, expect, it } from 'vitest';
import { portfolioInsights } from '../insights.js';
import {
  biggestLeverText,
  diagnoseConcentration,
  gapToCap,
  holdingQuality,
  leverOptions,
} from '../leverage.js';
import { measurePortfolio } from '../metrics.js';
import { findMove } from '../moves.js';
import { buildRoadmap } from '../roadmap.js';
import { THRESHOLDS as T } from '../thresholds.js';

function holding(symbol, last, average, extra = {}) {
  return { symbol, quantity: 1, lastPrice: last, averagePrice: average, ...extra };
}

describe('quality-aware lever', () => {
  it('does not infer company quality from returns or news', () => {
    expect(holdingQuality({ symbol: 'A', returnPct: -0.3 })).toBe('unknown');
    expect(holdingQuality({ symbol: 'B', returnPct: 0.2 })).toBe('unknown');
    expect(holdingQuality({ symbol: 'C', returnPct: null })).toBe('unknown');
    expect(holdingQuality(
      { symbol: 'D', returnPct: 0.1 },
      { news: [{ symbol: 'D', negative: true }] },
    )).toBe('unknown');
    expect(holdingQuality({ symbol: 'A' }, { qualityFlags: { A: 'fail' } })).toBe('weak');
    expect(holdingQuality({ symbol: 'B' }, { qualityFlags: { B: 'pass' } })).toBe('strong');
  });

  it('uses diversify, never trim, for a thin book of good stocks', () => {
    const holdings = [
      holding('HDFCBANK', 200, 100, { sector: 'Private banks' }),
      holding('CAMS', 180, 100, { sector: 'NBFCs' }),
      holding('INFY', 160, 100, { sector: 'Information technology' }),
      holding('TCS', 140, 100, { sector: 'Information technology' }),
      holding('RELIANCE', 120, 100, { sector: 'Oil and gas' }),
    ];
    const measured = measurePortfolio(holdings, null);
    expect(measured.holdings).toBe(5);
    expect(measured.holdings).toBeLessThan(T.THIN_BOOK_NAMES);
    const diagnosis = diagnoseConcentration(measured);
    expect(diagnosis.cause).toBe('thin-book');
    expect(findMove('trim-oversized').applies({ ...measured, news: [] })).toBe(false);
    expect(findMove('diversify-thin-book').applies({ ...measured, news: [] })).toBe(true);
    const roadmap = buildRoadmap(measured, { watchlist: [] });
    expect(roadmap.steps[0]?.id).toBe('diversify-thin-book');
    expect(roadmap.steps.map((step) => step.id)).not.toContain('trim-oversized');
    const text = biggestLeverText(measured);
    expect(text).toMatch(/5 stocks/);
    expect(text).toMatch(/without selling/i);
    expect(text.toLowerCase()).not.toMatch(/consider bringing hdfcbank/);
    const view = portfolioInsights({ holdings, watchlist: [] });
    expect(view.verdict.headline).toMatch(/without selling/i);
    expect(view.verdict.headline.toLowerCase()).not.toContain('consider bringing hdfcbank');
  });

  it('does not propose a trim solely because an oversized holding is in loss', () => {
    const holdings = [
      holding('WEAK', 120, 200, { sector: 'Cement' }),
      ...Array.from({ length: 19 }, (_, index) => holding(
        `W${index}`,
        40,
        35,
        { sector: index % 2 ? 'Metals' : 'Oil and gas' },
      )),
    ];
    const measured = measurePortfolio(holdings, null);
    expect(measured.holdings).toBeGreaterThanOrEqual(T.THIN_BOOK_NAMES);
    expect(diagnoseConcentration(measured).cause).toBe('strong-overgrown');
    expect(diagnoseConcentration(measured, { qualityFlags: { WEAK: 'fail' } }).cause).toBe('weak-oversized');
    expect(findMove('trim-oversized').applies({ ...measured, news: [] })).toBe(false);
    expect(findMove('trim-oversized').symbols({ ...measured, news: [] })).toEqual([]);
    const text = biggestLeverText(measured);
    expect(text).toMatch(/WEAK/);
    expect(text).toMatch(/review company quality/i);
  });

  it('allows trim only above the hard cap for a strong name in a wide book', () => {
    const soft = measurePortfolio([
      holding('STRONG', 110, 80, { sector: 'Private banks' }),
      ...Array.from({ length: 19 }, (_, index) => holding(
        `S${index}`,
        45,
        40,
        { sector: index % 2 ? 'Metals' : 'Oil and gas' },
      )),
    ], null);
    expect(soft.rows[0].weight).toBeGreaterThan(T.SINGLE_STOCK_OK);
    expect(soft.rows[0].weight).toBeLessThanOrEqual(T.SINGLE_STOCK_HARD);
    expect(diagnoseConcentration(soft).cause).toBe('strong-overgrown');
    expect(findMove('trim-oversized').applies({ ...soft, news: [] })).toBe(false);
    expect(leverOptions(soft)[0]?.kind).toBe('pause');
    expect(biggestLeverText(soft)).toMatch(/review company quality/i);

    const hard = measurePortfolio([
      holding('STRONG', 220, 100, { sector: 'Private banks' }),
      ...Array.from({ length: 19 }, (_, index) => holding(
        `H${index}`,
        40,
        35,
        { sector: index % 2 ? 'Metals' : 'Oil and gas' },
      )),
    ], null);
    expect(hard.rows[0].weight).toBeGreaterThan(T.SINGLE_STOCK_HARD);
    expect(diagnoseConcentration(hard).hard.map((row) => row.symbol)).toContain('STRONG');
    expect(findMove('trim-oversized').applies({ ...hard, news: [] })).toBe(true);
    expect(biggestLeverText(hard)).toMatch(/15%|hard line|trimming/i);
  });

  it('handles a single holding, equal weights, and missing quality', () => {
    const one = measurePortfolio([holding('ONLY', 100, 80)], null);
    expect(diagnoseConcentration(one).cause).toBe('thin-book');
    expect(gapToCap(one).newMoney).toBeGreaterThan(0);

    const equal = measurePortfolio(
      Array.from({ length: 20 }, (_, index) => holding(`E${index}`, 100, 90, { sector: 'Metals' })),
      null,
    );
    expect(diagnoseConcentration(equal).cause).toBe('ok');
    expect(leverOptions(equal)).toEqual([]);
    expect(biggestLeverText(equal)).toBe('');

    const unknown = measurePortfolio([
      { symbol: 'X', quantity: 1, lastPrice: 200, sector: 'Metals' },
      ...Array.from({ length: 19 }, (_, index) => holding(`U${index}`, 40, 40, { sector: 'Oil and gas' })),
    ], null);
    expect(diagnoseConcentration(unknown).unknown.map((row) => row.symbol)).toContain('X');
  });
});
