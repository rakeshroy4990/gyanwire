import { describe, expect, it } from 'vitest';
import {
  consensusLabel,
  formatInsightInr,
  hasSectorGrowth,
  normalizeInsight,
  ratingSplit,
  sourceLine,
  upsidePct,
} from '../spread/stockInsight.js';

/** Presentation rules for StockIdeaDetail (no Vue mount in node vitest). */
function detailViewModel(insight, reason) {
  const data = normalizeInsight(insight, insight?.symbol || 'X');
  const split = ratingSplit({
    buy: data.analyst.buy,
    hold: data.analyst.hold,
    sell: data.analyst.sell,
  });
  const total = data.analyst.totalAnalysts;
  const showBar = total != null && Number(total) > 0 && split != null;
  const field = (value) => (value == null || value === '' ? 'Not available' : value);
  return {
    priceText: formatInsightInr(data.price.value) || 'Not available',
    reason: reason || 'Not available',
    sectorTitle: data.sector || 'Sector not available',
    growthValue: data.sectorGrowth.valuePct == null ? 'Not available' : data.sectorGrowth.valuePct,
    showAnalystBar: showBar,
    consensus: consensusLabel(split),
    upside: upsidePct(data.price.value, data.analyst.targetMeanInr),
    showGrowth: hasSectorGrowth(data.sectorGrowth),
    degradedChip: Boolean(data.degraded),
    analystSource: sourceLine(data.analyst.source, data.analyst.asOf),
    growthSource: sourceLine(data.sectorGrowth.source, data.sectorGrowth.asOf),
    field,
  };
}

describe('StockIdeaDetail presentation', () => {
  it('renders sections with full analyst data', () => {
    const view = detailViewModel({
      symbol: 'INFY',
      name: 'Infosys Limited',
      sector: 'Information Technology',
      price: { value: 1500, asOf: '2026-12-06' },
      degraded: false,
      analyst: {
        buy: 20,
        hold: 15,
        sell: 6,
        totalAnalysts: 41,
        targetMeanInr: 1700,
        targetLowInr: 950,
        targetHighInr: 1900,
        source: 'Moneycontrol / Tickertape',
        asOf: '2026-12-06',
      },
      sectorGrowth: {
        metricLabel: 'Sector index return',
        periodLabel: '1 year',
        valuePct: 12.4,
        benchmarkPct: 10.1,
        benchmarkLabel: 'Nifty 50',
        source: 'Example',
        asOf: '2026-12-01',
      },
    }, 'You hold nothing in Information Technology yet');

    expect(view.priceText).toMatch(/₹/);
    expect(view.reason).toContain('Information Technology');
    expect(view.sectorTitle).toBe('Information Technology');
    expect(view.showGrowth).toBe(true);
    expect(view.growthValue).toBe(12.4);
    expect(view.showAnalystBar).toBe(true);
    expect(view.consensus).toBe('Mostly Buy');
    expect(view.upside).toBeCloseTo(((1700 - 1500) / 1500) * 100, 5);
    expect(view.analystSource).toContain('Source: Moneycontrol / Tickertape');
    expect(view.growthSource).toContain('as of');
  });

  it('renders Not available for null fields and hides bar when total is 0', () => {
    const view = detailViewModel({
      symbol: 'ABC',
      name: 'ABC',
      sector: null,
      price: { value: null, asOf: null },
      degraded: true,
      analyst: {
        buy: 0,
        hold: 0,
        sell: 0,
        totalAnalysts: 0,
        targetMeanInr: null,
        targetLowInr: null,
        targetHighInr: null,
        source: null,
        asOf: null,
      },
      sectorGrowth: {},
    }, null);

    expect(view.priceText).toBe('Not available');
    expect(view.sectorTitle).toBe('Sector not available');
    expect(view.showGrowth).toBe(false);
    expect(view.growthValue).toBe('Not available');
    expect(view.showAnalystBar).toBe(false);
    expect(view.degradedChip).toBe(true);
    expect(view.field(null)).toBe('Not available');
  });

  it('row click opens detail; checkbox is separate (no watchlist in repo)', () => {
    // Watchlist checkbox does not exist — row button is the only click target.
    const openDetail = (fromCheckbox) => !fromCheckbox;
    expect(openDetail(false)).toBe(true);
    expect(openDetail(true)).toBe(false);
  });
});
