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

  it('keeps fill prices and leaves a sell with no fill blank', () => {
    const rows = historyRows([
      { symbol: 'OLECTRA', side: 'buy', quantity: 271, price: 969.7, pnl: 12, recordedAt: '2026-12-24T13:09:02+05:30' },
      { symbol: 'OLECTRA', side: 'sell', quantity: 250, price: 1014, pnl: 2511.8, recordedAt: '2026-12-24T10:00:00Z' },
      { symbol: 'INFY', side: 'sell', quantity: 10, price: null, pnl: null, recordedAt: '2026-12-23T10:00:00Z' },
    ]);

    expect(rows[0]).toMatchObject({ symbol: 'OLECTRA', sideLabel: 'Bought', quantity: 271, price: 969.7, pnl: null });
    expect(rows[1]).toMatchObject({ symbol: 'OLECTRA', sideLabel: 'Sold', quantity: 250, price: 1014, pnl: 2511.8 });
    expect(rows[2]).toMatchObject({ symbol: 'INFY', sideLabel: 'Sold', price: null, pnl: null });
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
