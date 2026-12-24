import { describe, expect, it } from 'vitest';
import { historyRows, sideLabel } from '../shareHistory.js';
import { marketProfile } from '../marketProfile.js';

describe('share history rows', () => {
  it('keeps newest events and labels buys and sells', () => {
    const rows = historyRows([
      { symbol: 'infy', side: 'buy', quantity: 5, price: 130, pnl: null, recordedAt: '2026-12-02T10:00:00Z' },
      { symbol: 'TCS', side: 'sell', quantity: 2, price: 220, pnl: 40, recordedAt: '2026-12-03T10:00:00Z' },
    ]);

    expect(rows.map((row) => row.symbol)).toEqual(['TCS', 'INFY']);
    expect(rows[0].sideLabel).toBe('Sold');
    expect(rows[1].sideLabel).toBe('Bought');
    expect(rows[1].pnl).toBeNull();
    expect(sideLabel('buy')).toBe('Bought');
  });

  it('drops rows without a symbol or a buy/sell side', () => {
    expect(historyRows([{ side: 'buy' }, { symbol: 'INFY', side: 'hold' }])).toEqual([]);
  });
});

describe('History tab routes', () => {
  it('adds History next to News for Kite and Tickertape', () => {
    expect(marketProfile('kite-news').routes.history).toBe('kite-history');
    expect(marketProfile('kite-history').routes.historyShare).toBe('kite-history-share');
    expect(marketProfile('tickertape-news').routes.history).toBe('tickertape-history');
    expect(marketProfile('tickertape-history-share').routes.historyShare).toBe('tickertape-history-share');
  });
});
