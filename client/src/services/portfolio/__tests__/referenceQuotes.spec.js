import { describe, expect, it } from 'vitest';
import {
  applyQuotes,
  bookDividendTotal,
  dividendPayloadFrom,
  mergeDividendPayload,
  quotesReturnedFor,
  quotesToFetch,
  rememberDividends,
  savedDividendEstimate,
  savedDividendTotal,
} from '../reference.js';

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

  it('does not quote a holding whose quantity changed when dividend per share is already saved', () => {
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
    ], 5000 + 1000)).toEqual([]);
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

  it('reads tradingsymbol the same way the strip reads the book', () => {
    expect(quotesToFetch({
      savedAt: 5000,
      quoted: {},
      dividends: {},
    }, [{ tradingsymbol: 'TCS', quantity: 2 }])).toEqual(['TCS']);
  });
});

describe('rememberDividends', () => {
  it('saves quantity times dividend per share without inventing zero from a missing rate', () => {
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
    });
  });

  it('does not recompute a saved dividend when an empty quote meets a new quantity', () => {
    const reference = {
      quoted: { INFY: true },
      dividendPerShare: { INFY: 18 },
      dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
    };
    expect(rememberDividends(reference, [{ symbol: 'INFY', quantity: 12 }], [])).toBe(reference);
  });

  it('rescales a changed quantity with the same dividend per share', () => {
    const next = rememberDividends({
      quoted: { INFY: true, TCS: true },
      dividendPerShare: { INFY: 18, TCS: 20 },
      dividends: {
        INFY: { quantity: 10, perShare: 18, yearly: 180 },
        TCS: { quantity: 5, perShare: 20, yearly: 100 },
      },
    }, [
      { symbol: 'INFY', quantity: 4 },
      { symbol: 'TCS', quantity: 5 },
    ]);
    expect(next.dividends.INFY).toEqual({ quantity: 4, perShare: 18, yearly: 72 });
    expect(next.dividends.TCS).toEqual({ quantity: 5, perShare: 20, yearly: 100 });
  });

  it('drops a sold holding from the saved dividend book', () => {
    const next = rememberDividends({
      quoted: { INFY: true, TCS: true },
      dividendPerShare: { INFY: 18, TCS: 20 },
      dividends: {
        INFY: { quantity: 10, perShare: 18, yearly: 180 },
        TCS: { quantity: 5, perShare: 20, yearly: 100 },
      },
    }, [{ symbol: 'INFY', quantity: 10 }]);
    expect(next.dividends).toEqual({
      INFY: { quantity: 10, perShare: 18, yearly: 180 },
    });
    expect(next.totalYearly).toBe(180);
  });

  it('replaces a saved dividend with zero when the quote says zero', () => {
    const next = rememberDividends({
      quoted: { INFY: true },
      dividendPerShare: { INFY: 0 },
      dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
    }, [{ symbol: 'INFY', quantity: 10 }], ['INFY']);
    expect(next.dividends.INFY).toEqual({ quantity: 10, perShare: 0, yearly: 0 });
  });

  it('keeps a saved dividend when a later quote has no per-share rate', () => {
    const reference = {
      quoted: { INFY: true },
      dividendPerShare: {},
      dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
    };
    expect(rememberDividends(reference, [{ symbol: 'INFY', quantity: 10 }])).toBe(reference);
    expect(savedDividendTotal(reference, ['INFY'])).toBe(180);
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

  it('stores an explicit zero dividend per share from a successful quote', () => {
    const next = applyQuotes({
      dividendPerShare: { INFY: 18 },
    }, [
      { symbol: 'INFY', dividendPerShare: 0 },
    ], 9000, '2026-12-13');
    expect(next.dividendPerShare.INFY).toBe(0);
  });

  it('keeps a saved last dividend when the new quote has none', () => {
    const next = applyQuotes({
      dividendYields: { INFY: 0.02 },
      dividendPerShare: { INFY: 18 },
      lastDividends: { INFY: { date: '2025-06-01', amount: 18 } },
      events: [],
    }, [
      { symbol: 'INFY', dividendYield: null, dividendPerShare: null },
    ], 9000, '2026-12-13');
    expect(next.dividendPerShare).toEqual({ INFY: 18 });
    expect(next.lastDividends).toEqual({ INFY: { date: '2025-06-01', amount: 18 } });
  });
});

describe('quotesReturnedFor', () => {
  it('is true only when every requested symbol came back', () => {
    expect(quotesReturnedFor(['INFY', 'TCS'], [
      { symbol: 'INFY', dividendPerShare: 18 },
      { symbol: 'tcs', dividendPerShare: 0 },
    ])).toBe(true);
    expect(quotesReturnedFor(['INFY', 'TCS'], [
      { symbol: 'INFY', dividendPerShare: 18 },
    ])).toBe(false);
  });

  it('is true for an empty todo and treats duplicate symbols as one need', () => {
    expect(quotesReturnedFor([], [])).toBe(true);
    expect(quotesReturnedFor(['INFY', 'INFY'], [{ symbol: 'INFY' }])).toBe(true);
    expect(quotesReturnedFor(['INFY', 'TCS', 'INFY'], [{ symbol: 'INFY' }])).toBe(false);
  });
});

describe('savedDividendTotal', () => {
  it('keeps a saved yearly zero as a real last calc, not missing', () => {
    expect(savedDividendTotal({
      dividends: { NSDL: { quantity: 8, perShare: 0, yearly: 0 } },
    }, ['NSDL'])).toBe(0);
    expect(savedDividendTotal({
      dividends: {
        INFY: { quantity: 10, perShare: 18, yearly: 180 },
        NSDL: { quantity: 8, perShare: 0, yearly: 0 },
      },
    }, ['INFY', 'NSDL', 'MISSING'])).toBe(180);
  });
});

describe('bookDividendTotal', () => {
  it('prefers the saved yearly map when present', () => {
    expect(bookDividendTotal({
      dividendPerShare: { INFY: 99 },
      dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
    }, [{ symbol: 'INFY', quantity: 10 }])).toBe(180);
  });

  it('uses current quantity times saved per-share when the saved quantity is stale', () => {
    expect(bookDividendTotal({
      dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
    }, [{ symbol: 'INFY', quantity: 4 }])).toBe(72);
  });

  it('falls back to quantity times dividend per share when yearly rows are not saved yet', () => {
    expect(bookDividendTotal({
      dividendPerShare: { INFY: 18, TCS: 20 },
      dividends: {},
    }, [
      { symbol: 'INFY', quantity: 10 },
      { symbol: 'TCS', quantity: 5 },
    ])).toBe(280);
  });

  it('falls back to value times yield when per-share is missing', () => {
    expect(bookDividendTotal({
      dividendYields: { INFY: 0.02 },
      dividends: {},
      dividendPerShare: {},
    }, [
      { symbol: 'INFY', quantity: 10, lastPrice: 1000 },
    ])).toBe(200);
  });

  it('returns null when neither yearly rows nor per-share rates are on file', () => {
    expect(bookDividendTotal({ dividends: {}, dividendPerShare: {} }, [
      { symbol: 'INFY', quantity: 10 },
    ])).toBeNull();
  });

  it('does not reuse an unmatched saved book total', () => {
    expect(bookDividendTotal({
      dividends: {},
      totalYearly: 73429.87,
    }, [{ symbol: 'INFY', quantity: 10 }])).toBeNull();
  });
});

describe('mergeDividendPayload / dividendPayloadFrom', () => {
  it('keeps quantity × per share rows and the book total for the server', () => {
    const payload = dividendPayloadFrom({
      dividends: {
        INFY: { quantity: 10, perShare: 18, yearly: 180 },
        TCS: { quantity: 5, perShare: 20, yearly: 100 },
      },
      dividendPerShare: { INFY: 18, TCS: 20 },
    });
    expect(payload.totalYearly).toBe(280);
    expect(payload.dividends.INFY).toEqual({ quantity: 10, perShare: 18, yearly: 180 });
  });

  it('merges a server payload so refresh can show the last calculation', () => {
    const next = mergeDividendPayload({
      key: 'reference',
      dividends: {},
      dividendPerShare: {},
    }, {
      dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
      dividendPerShare: { INFY: 18 },
      totalYearly: 180,
    });
    expect(next.dividends.INFY.yearly).toBe(180);
    expect(next.totalYearly).toBe(180);
    expect(bookDividendTotal(next, [{ symbol: 'INFY', quantity: 10 }])).toBe(180);
  });
});

describe('savedDividendEstimate', () => {
  it('builds the last calculation for the drawer from saved yearly amounts', () => {
    const estimate = savedDividendEstimate({
      names: { INFY: 'Infosys' },
      dividends: {
        INFY: { quantity: 10, perShare: 18, yearly: 180 },
        TCS: { quantity: 5, perShare: 20, yearly: 100 },
        NSDL: { quantity: 8, perShare: 0, yearly: 0 },
      },
    }, [
      { symbol: 'INFY', quantity: 10 },
      { symbol: 'TCS', quantity: 5 },
      { symbol: 'NSDL', quantity: 8 },
    ]);
    expect(estimate.yearly).toBe(280);
    expect(estimate.monthly).toBeCloseTo(280 / 12);
    expect(estimate.payers).toEqual([
      {
        symbol: 'INFY',
        name: 'Infosys',
        yearly: 180,
        monthly: 15,
        dividendPerShare: 18,
        share: 180 / 280,
      },
      {
        symbol: 'TCS',
        name: '',
        yearly: 100,
        monthly: 100 / 12,
        dividendPerShare: 20,
        share: 100 / 280,
      },
    ]);
  });

  it('returns null when nothing has been saved yet', () => {
    expect(savedDividendEstimate({ dividends: {} }, [{ symbol: 'INFY', quantity: 10 }])).toBeNull();
  });

  it('does not invent payers from the whole cache when the book is empty', () => {
    expect(savedDividendEstimate({
      dividends: {
        INFY: { quantity: 10, perShare: 18, yearly: 180 },
        TCS: { quantity: 5, perShare: 20, yearly: 100 },
      },
    }, [])).toBeNull();
  });

  it('uses tradingsymbol holdings so strip totals and drawer payers stay on the same book', () => {
    const reference = {
      names: { INFY: 'Infosys' },
      dividends: {
        INFY: { quantity: 10, perShare: 18, yearly: 180 },
        TCS: { quantity: 5, perShare: 20, yearly: 100 },
      },
    };
    const holdings = [{ tradingsymbol: 'INFY', quantity: 10 }];
    expect(savedDividendTotal(reference, holdings.map((row) => row.tradingsymbol))).toBe(180);
    const estimate = savedDividendEstimate(reference, holdings);
    expect(estimate.yearly).toBe(180);
    expect(estimate.payers.map((row) => row.symbol)).toEqual(['INFY']);
  });

  it('returns null for a saved yearly zero so the strip alone shows the last ₹0 calc', () => {
    expect(savedDividendEstimate({
      dividends: { NSDL: { quantity: 8, perShare: 0, yearly: 0 } },
    }, [{ symbol: 'NSDL', quantity: 8 }])).toBeNull();
  });
});

it('keeps the strip and drawer totals consistent across saved, fallback and unknown holdings', () => {
  const reference = { dividends: { A: {quantity: 2, perShare: 10, yearly: 20} }, dividendPerShare: {B: 3}, dividendYields: {C: .04} };
  const holdings = [{symbol:'A',quantity:4},{symbol:'B',quantity:5},{symbol:'C',quantity:2,price:100},{symbol:'D',quantity:4}];
  expect(bookDividendTotal(reference, holdings)).toBe(63);
  expect(savedDividendEstimate(reference, holdings)).toMatchObject({yearly:63, used:3, skipped:1});
});
