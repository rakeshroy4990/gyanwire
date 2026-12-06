import { describe, expect, it } from 'vitest';
import {
  buildSpreadDrawerState,
  canShowStockView,
  footerWatchlistDisabled,
  shouldShowHonestyNote,
} from '../spread/spreadDrawerModel.js';
import { buildSpreadBlock } from '../summaryViewModel.js';

describe('spread drawer presentation rules', () => {
  it('builds N candidate rows from the existing universe', () => {
    const spread = buildSpreadBlock({
      extraHoldingsCount: 3,
      newMoneyInr: 300000,
      portfolioValueInr: 5_000_000,
      capPct: 7,
      coveragePct: 40,
      rows: [{ symbol: 'HDFCBANK', value: 1_000_000, sector: 'Financial Services' }],
    });
    const state = buildSpreadDrawerState({
      model: {
        spread,
        overCapHoldings: ['HDFCBANK'],
        capPct: 7,
        extraHoldingsCount: 3,
        newMoneyInr: 300000,
        coveragePct: 40,
      },
      stockRouteName: 'tickertape-analyst',
    });
    expect(state.candidates.length).toBe(3);
    expect(state.candidates.every((row) => row.symbol !== 'HDFCBANK')).toBe(true);
    expect(state.titleAmount).toMatch(/₹/);
    expect(state.showView).toBe(true);
    expect(state.showWatchlist).toBe(false);
  });

  it('hides View when no stock route name is provided', () => {
    expect(canShowStockView('')).toBe(false);
    expect(canShowStockView(null)).toBe(false);
    expect(canShowStockView('kite-analyst')).toBe(true);
  });

  it('shows honesty note only when coveragePct < 80', () => {
    expect(shouldShowHonestyNote(28.2)).toBe(true);
    expect(shouldShowHonestyNote(80)).toBe(false);
    expect(shouldShowHonestyNote(90)).toBe(false);
  });

  it('disables footer watchlist button at 0 selected', () => {
    expect(footerWatchlistDisabled(0)).toBe(true);
    expect(footerWatchlistDisabled(2)).toBe(false);
  });
});
