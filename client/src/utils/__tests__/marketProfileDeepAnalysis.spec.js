import { describe, expect, it } from 'vitest';
import { marketProfile } from '../marketProfile.js';
import { kiteAccount } from '../kiteView.js';
import { normalizeSearchSymbol, rankTopHoldings } from '../deepAnalysisHoldings.js';

describe('marketProfile Deep Analysis tab wiring', () => {
  it('exposes deepAnalysis route under Kite share market', () => {
    const kite = marketProfile('kite-deep-analysis');
    expect(kite.id).toBe('kite');
    expect(kite.routes.deepAnalysis).toBe('kite-deep-analysis');
  });

  it('exposes deepAnalysis route under Tickertape share market', () => {
    const tt = marketProfile('tickertape-deep-analysis');
    expect(tt.id).toBe('tickertape');
    expect(tt.routes.deepAnalysis).toBe('tickertape-deep-analysis');
  });
});

describe('rankTopHoldings & normalizeSearchSymbol', () => {
  it('ranks top 5 user holdings by market value descending with portfolio share %', () => {
    const holdings = [
      { symbol: 'SBIN.NS', quantity: 10, price: 800 }, // 8,000
      { symbol: 'RELIANCE', value: 50000 },            // 50,000 (#1)
      { symbol: 'TCS', value: 30000 },                 // 30,000 (#2)
      { symbol: 'INFY', quantity: 10, lastPrice: 1500 }, // 15,000 (#4)
      { symbol: 'HDFCBANK', value: 25000 },            // 25,000 (#3)
      { symbol: 'ITC', value: 12000 },                 // 12,000 (#5)
      { symbol: 'WIPRO', value: 4000 },                // excluded (#7)
    ];

    const top5 = rankTopHoldings(holdings, 5);
    expect(top5).toHaveLength(5);
    expect(top5.map((h) => h.symbol)).toEqual(['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ITC']);
    expect(top5[0].rank).toBe(1);
    expect(top5[0].weightPct).toBeCloseTo(34.7, 1);
  });

  it('matches Kite invested ordering using broker quantities and average prices, even when market values differ', () => {
    const raw = [
      { tradingsymbol: 'HAL', quantity: 49, average_price: 4363, last_price: 5600 },
      { tradingsymbol: 'SHARDACROP', quantity: 423, average_price: 316478.70 / 423, last_price: 613.80 },
      { tradingsymbol: 'LICI', quantity: 760, average_price: 305962.90 / 760, last_price: 403 },
      { tradingsymbol: 'THERMAX', quantity: 120, t1_quantity: 10, average_price: 2830.10, last_price: 2656.50 },
      { tradingsymbol: 'HDFCBANK', quantity: 812, average_price: 577875.60 / 812, last_price: 850 },
      { tradingsymbol: 'CAMS', quantity: 840, average_price: 558350.60 / 840, last_price: 704.50 },
    ].map(row => ({ ...row, exchange: 'NSE' }));
    const { holdings } = kiteAccount([{ name: 'get_holdings', ok: true, data: raw }]);
    const invested = rankTopHoldings(holdings, 5, { rankBy: 'invested' });
    const market = rankTopHoldings(holdings, 5);
    expect(invested.map(h => h.symbol)).toEqual(['HDFCBANK', 'CAMS', 'THERMAX', 'SHARDACROP', 'LICI']);
    expect(market.map(h => h.symbol)).toEqual(['HDFCBANK', 'CAMS', 'THERMAX', 'LICI', 'HAL']);
    expect(invested[2]).toMatchObject({ exchange: 'NSE', quantity: 130 });
    expect(invested[2].investedValue).toBeCloseTo(367913, 2);
    expect(invested[0].weightPct).toBe(market[0].weightPct);
    expect(invested[0].weightPct).toBeCloseTo(690200 / holdings.reduce((sum, row) => sum + row.value, 0) * 100, 1);
    // Price moves must not change the ranking by original invested capital.
    const repriced = holdings.map(row => ({ ...row, value: row.symbol === 'HAL' ? 10000000 : row.value }));
    expect(rankTopHoldings(repriced, 5, { rankBy: 'invested' }).map(h => h.symbol)).toEqual(invested.map(h => h.symbol));
  });

  it('uses known cost basis, merges same-listing lots and never substitutes market value for unknown invested capital', () => {
    const holdings = [
      { symbol: 'ABC', exchange: 'NSE', quantity: 5, average: 100, value: 1000 },
      { symbol: 'ABC', exchange: 'NSE', quantity: 10, average: 110, value: 2000 },
      { symbol: 'DEF', quantity: 10, investedValue: 1400, value: 500 },
      { symbol: 'GHI', quantity: 10, value: 5000, pnl: 4000 },
      { symbol: 'UNKNOWN', quantity: 100, value: 100000 },
      { symbol: 'SOLD', quantity: 0, investedValue: 20000, value: 0 },
    ];
    const top = rankTopHoldings(holdings, 5, { rankBy: 'invested' });
    expect(top.map(h => [h.symbol, h.investedValue])).toEqual([['ABC', 1600], ['DEF', 1400], ['GHI', 1000]]);
    expect(top[0].quantity).toBe(15);
  });

  it('normalizes user search input stripping .NS/.BO suffixes', () => {
    expect(normalizeSearchSymbol('  tatamotors.ns ')).toBe('TATAMOTORS');
    expect(normalizeSearchSymbol('zomato.bo')).toBe('ZOMATO');
    expect(normalizeSearchSymbol('M&M')).toBe('M&M');
  });
});
