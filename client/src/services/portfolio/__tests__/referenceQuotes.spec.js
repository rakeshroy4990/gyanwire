import { describe, expect, it } from 'vitest';
import { applyQuotes, quotesToFetch, rememberDividends } from '../reference.js';

const week = 7 * 24 * 60 * 60 * 1000;

describe('quotesToFetch', () => {
  it('leaves a saved dividend alone when quantity and dividend per share still match', () => {
    expect(quotesToFetch({
      savedAt: 1000,
      quoted: { INFY: true },
      dividendPerShare: { INFY: 18 },
      dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
    }, [{ symbol: 'INFY', quantity: 10 }], 1000 + week)).toEqual([]);
  });

  it('sends only the holding whose quantity or dividend per share no longer matches', () => {
    const reference = {
      savedAt: 5000,
      quoted: { INFY: true, TCS: true, HDFC: true },
      dividendPerShare: { INFY: 18, TCS: 20, HDFC: 22 },
      dividends: {
        INFY: { quantity: 10, perShare: 18, yearly: 180 },
        TCS: { quantity: 5, perShare: 20, yearly: 100 },
        HDFC: { quantity: 2, perShare: 10, yearly: 20 },
      },
    };
    expect(quotesToFetch(reference, [
      { symbol: 'infy', quantity: 10 },
      { symbol: 'TCS', quantity: 8 },
      { symbol: 'HDFC', quantity: 2 },
      { symbol: 'TCS', quantity: 8 },
    ], 5000 + 1000)).toEqual(['TCS', 'HDFC']);
  });

  it('fetches a holding that has never had a dividend saved', () => {
    expect(quotesToFetch({
      savedAt: 5000,
      quoted: { INFY: true },
      dividendYields: { INFY: 0.02 },
      dividendPerShare: { INFY: 18 },
      dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
    }, [
      { symbol: 'INFY', quantity: 10 },
      { symbol: 'TCS', quantity: 2 },
    ], 5000 + 1000)).toEqual(['TCS']);
  });

  it('does not ask again after a quote saved a zero dividend for the same quantity', () => {
    expect(quotesToFetch({
      savedAt: 5000,
      quoted: { NSDL: true },
      dividendYields: {},
      dividends: { NSDL: { quantity: 8, perShare: 0, yearly: 0 } },
    }, [{ symbol: 'NSDL', quantity: 8 }], 5000 + week)).toEqual([]);
  });
});

describe('rememberDividends', () => {
  it('saves quantity times dividend per share for each invested stock', () => {
    const next = rememberDividends({
      key: 'reference',
      dividendPerShare: { INFY: 18 },
      quoted: { INFY: true, NSDL: true },
      dividends: {},
    }, [
      { symbol: 'INFY', quantity: 10 },
      { symbol: 'NSDL', quantity: 4 },
    ]);
    expect(next.dividends).toEqual({
      INFY: { quantity: 10, perShare: 18, yearly: 180 },
      NSDL: { quantity: 4, perShare: 0, yearly: 0 },
    });
  });

  it('keeps the saved dividend when quantity and dividend per share are unchanged', () => {
    const reference = {
      dividendPerShare: { INFY: 18 },
      quoted: { INFY: true },
      dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
    };
    expect(rememberDividends(reference, [{ symbol: 'INFY', quantity: 10 }])).toBe(reference);
  });
});

describe('applyQuotes', () => {
  it('stores a yield and a future ex-date, and clears a yield that came back empty', () => {
    const next = applyQuotes({
      savedAt: 1,
      sectors: { INFY: 'IT' },
      betas: {},
      dividendYields: { INFY: 0.02, TCS: 0.01 },
      events: [
        { symbol: 'INFY', kind: 'ex-dividend', date: '2026-01-01', label: 'Ex-dividend' },
        { symbol: 'HDFC', kind: 'results', date: '2026-12-18', label: 'Results' },
      ],
    }, [
      { symbol: 'INFY', dividendYield: 0.025, exDividendDate: '2026-12-20' },
      { symbol: 'TCS', dividendYield: null, exDividendDate: '2020-01-01' },
    ], 9000, '2026-12-13');

    expect(next.dividendYields).toEqual({ INFY: 0.025, TCS: 0.01 });
    expect(next.events).toEqual([
      { symbol: 'HDFC', kind: 'results', date: '2026-12-18', label: 'Results' },
      { symbol: 'INFY', kind: 'ex-dividend', date: '2026-12-20', label: 'Ex-dividend' },
    ]);
    expect(next.quoted).toEqual({ INFY: true, TCS: true });
    expect(next.lastDividends).toEqual({});
    expect(next.savedAt).toBe(9000);
    expect(next.sectors.INFY).toBe('IT');
  });

  it('keeps the last dividend when the yield itself is empty', () => {
    const next = applyQuotes({
      dividendYields: {},
      events: [],
    }, [
      { symbol: 'NSDL', dividendYield: null, lastDividendDate: '2025-09-19', lastDividendAmount: 2, name: 'National Securities Depository' },
    ], 9000, '2026-12-13');
    expect(next.dividendYields).toEqual({});
    expect(next.lastDividends).toEqual({ NSDL: { date: '2025-09-19', amount: 2 } });
    expect(next.names).toEqual({ NSDL: 'National Securities Depository' });
  });
});
