import { describe, expect, it } from 'vitest';
import { marketProfile } from '../marketProfile.js';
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

  it('normalizes user search input stripping .NS/.BO suffixes', () => {
    expect(normalizeSearchSymbol('  tatamotors.ns ')).toBe('TATAMOTORS');
    expect(normalizeSearchSymbol('zomato.bo')).toBe('ZOMATO');
    expect(normalizeSearchSymbol('M&M')).toBe('M&M');
  });
});
