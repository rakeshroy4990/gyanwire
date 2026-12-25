import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/indexedDb.js', () => ({
  STORE_PORTFOLIO: 'portfolio_cache',
  idbGet: vi.fn(),
  idbPut: vi.fn(),
}));

vi.mock('../../services/portfolioDividends.service.js', () => ({
  fetchPortfolioDividends: vi.fn(),
  savePortfolioDividends: vi.fn(),
}));

vi.mock('../../services/stockQuote.service.js', () => ({
  fetchDividendQuote: vi.fn(),
}));

import { idbGet, idbPut } from '../../services/indexedDb.js';
import { fetchPortfolioDividends, savePortfolioDividends } from '../../services/portfolioDividends.service.js';
import { fetchDividendQuote } from '../../services/stockQuote.service.js';

const LATER = [
  'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK',
  'SBIN', 'ITC', 'LT', 'BHARTIARTL', 'KOTAKBANK',
  'AXISBANK', 'ASIANPAINT', 'MARUTI', 'SUNPHARMA', 'TITAN',
  'WIPRO',
];

function holding(symbol) {
  return { symbol, quantity: 10 };
}

describe('usePortfolioReference dividend fill', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    idbGet.mockResolvedValue({
      key: 'reference',
      savedAt: Date.now(),
      sectors: {},
      betas: {},
      dividendYields: {},
      dividendPerShare: {},
      dividends: {},
      names: {},
      lastDividends: {},
      events: [],
      quoted: {},
    });
    idbPut.mockResolvedValue(undefined);
    fetchPortfolioDividends.mockResolvedValue({ dividends: {}, dividendPerShare: {}, quoted: {} });
    savePortfolioDividends.mockResolvedValue({ saved: true });
    fetchDividendQuote.mockImplementation(async (symbol) => {
      if (symbol === 'SGBDE31III') {
        const error = new Error('Yahoo quote empty');
        error.status = 502;
        throw error;
      }
      return { symbol, name: symbol, dividendPerShare: 2, dividendYield: 0.01 };
    });
  });

  it('still fetches later holdings after one quote fails', async () => {
    vi.useFakeTimers();
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    const fill = api.fillQuotes(
      [holding('SGBDE31III'), ...LATER.map(holding)],
      'kite',
    );
    await vi.runAllTimersAsync();
    await fill;
    vi.useRealTimers();

    const asked = fetchDividendQuote.mock.calls.map(([symbol]) => symbol);
    expect(asked).toContain('RELIANCE');
    expect(asked).toContain('WIPRO');
    expect(api.reference.value.dividends.WIPRO).toEqual({
      quantity: 10,
      perShare: 2,
      yearly: 20,
    });
  });

  it('asks for a quote at most once per fill when the reply cannot settle the row', async () => {
    idbGet.mockResolvedValue({
      key: 'reference',
      savedAt: Date.now(),
      dividendYields: {},
      dividendPerShare: {},
      dividends: {},
      quoted: {},
      events: [],
    });
    fetchDividendQuote.mockImplementation(async (symbol) => (
      symbol === 'NSDL'
        ? { symbol, dividendPerShare: null, dividendYield: 0.02 }
        : { symbol, name: symbol, dividendPerShare: 2, dividendYield: 0.01 }
    ));
    vi.useFakeTimers();
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    const fill = api.fillQuotes([{ symbol: 'NSDL', quantity: 10 }, holding('WIPRO')], 'kite');
    await vi.runAllTimersAsync();
    await fill;
    vi.useRealTimers();

    const asked = fetchDividendQuote.mock.calls.map(([symbol]) => symbol);
    expect(asked.filter((symbol) => symbol === 'NSDL')).toHaveLength(1);
    expect(api.reference.value.dividends.WIPRO.yearly).toBe(20);
  });

  it('keeps the newest holdings when an older fill call finishes its server pull last', async () => {
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    await api.load('kite');

    let releaseOld;
    fetchPortfolioDividends
      .mockImplementationOnce(() => new Promise((resolve) => { releaseOld = resolve; }))
      .mockResolvedValueOnce({ dividends: {}, dividendPerShare: {}, quoted: {} });
    const older = api.fillQuotes([{ symbol: 'INFY', quantity: 10 }], 'kite');
    const newer = api.fillQuotes([{ symbol: 'INFY', quantity: 20 }], 'kite');
    await newer;
    releaseOld({ dividends: {}, dividendPerShare: {}, quoted: {} });
    await older;
    await newer;

    expect(api.reference.value.dividends.INFY).toEqual({ quantity: 20, perShare: 2, yearly: 40 });
  });

  it('tries the rest of the book again after the quote rate limit', async () => {
    let limited = true;
    fetchDividendQuote.mockImplementation(async (symbol) => {
      if (symbol === 'WIPRO' && limited) {
        limited = false;
        const error = new Error('Too many requests');
        error.status = 429;
        throw error;
      }
      return { symbol, name: symbol, dividendPerShare: 2, dividendYield: 0.01 };
    });
    vi.useFakeTimers();
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    const fill = api.fillQuotes([holding('INFY'), holding('WIPRO')], 'kite');
    await vi.advanceTimersByTimeAsync(5_000);
    await fill;
    expect(api.reference.value.dividends.INFY.yearly).toBe(20);
    expect(api.reference.value.dividends.WIPRO).toBeUndefined();

    await vi.advanceTimersByTimeAsync(61_000);
    await vi.runAllTimersAsync();
    vi.useRealTimers();

    expect(api.reference.value.dividends.WIPRO).toEqual({ quantity: 10, perShare: 2, yearly: 20 });
  });

  it('rescales a changed quantity with the saved per-share and writes that row to the server', async () => {
    idbGet.mockResolvedValue({
      key: 'reference',
      savedAt: Date.now(),
      dividendPerShare: { INFY: 2, TCS: 4 },
      dividends: {
        INFY: { quantity: 10, perShare: 2, yearly: 20 },
        TCS: { quantity: 5, perShare: 4, yearly: 20 },
      },
      quoted: { INFY: true, TCS: true },
      events: [],
    });
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    await api.fillQuotes([
      { symbol: 'INFY', quantity: 20 },
      { symbol: 'TCS', quantity: 5 },
    ], 'kite');

    expect(fetchDividendQuote).not.toHaveBeenCalled();
    expect(api.reference.value.dividends.INFY).toEqual({ quantity: 20, perShare: 2, yearly: 40 });
    expect(api.reference.value.dividends.TCS).toEqual({ quantity: 5, perShare: 4, yearly: 20 });
    expect(savePortfolioDividends).toHaveBeenCalled();
    const saved = savePortfolioDividends.mock.calls.at(-1)[1];
    expect(saved.dividends.INFY).toEqual({ quantity: 20, perShare: 2, yearly: 40 });
    expect(saved.dividends.TCS).toEqual({ quantity: 5, perShare: 4, yearly: 20 });
  });

  it('pulls a quote only for an added holding and leaves unchanged rows alone', async () => {
    idbGet.mockResolvedValue({
      key: 'reference',
      savedAt: Date.now(),
      dividendPerShare: { INFY: 2 },
      dividends: { INFY: { quantity: 10, perShare: 2, yearly: 20 } },
      quoted: { INFY: true },
      events: [],
    });
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    await api.fillQuotes([
      { symbol: 'INFY', quantity: 10 },
      { symbol: 'WIPRO', quantity: 8 },
    ], 'kite');

    expect(fetchDividendQuote.mock.calls.map(([symbol]) => symbol)).toEqual(['WIPRO']);
    expect(api.reference.value.dividends.INFY).toEqual({ quantity: 10, perShare: 2, yearly: 20 });
    expect(api.reference.value.dividends.WIPRO).toEqual({ quantity: 8, perShare: 2, yearly: 16 });
    const saved = savePortfolioDividends.mock.calls.at(-1)[1];
    expect(saved.dividends.WIPRO).toEqual({ quantity: 8, perShare: 2, yearly: 16 });
  });

  it('retries an added holding whose quote failed, and stops after the retry budget', async () => {
    vi.useFakeTimers();
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    const fill = api.fillQuotes([holding('SGBDE31III'), holding('INFY')], 'kite');
    await vi.advanceTimersByTimeAsync(5_000);
    await fill;
    await vi.advanceTimersByTimeAsync(10 * 61_000);
    await vi.runAllTimersAsync();
    vi.useRealTimers();

    const asked = fetchDividendQuote.mock.calls.map(([symbol]) => symbol);
    expect(asked.filter((symbol) => symbol === 'SGBDE31III')).toHaveLength(4);
    expect(asked.filter((symbol) => symbol === 'INFY')).toHaveLength(1);
    expect(api.reference.value.dividends.INFY.yearly).toBe(20);
  });

  it('sends the rescaled quantity and drops a sold stock on every write while a new stock is quoted', async () => {
    idbGet.mockResolvedValue({
      key: 'reference',
      savedAt: Date.now(),
      dividendPerShare: { INFY: 2, SOLD: 5 },
      dividends: {
        INFY: { quantity: 10, perShare: 2, yearly: 20 },
        SOLD: { quantity: 4, perShare: 5, yearly: 20 },
      },
      quoted: { INFY: true, SOLD: true },
      events: [],
    });
    fetchDividendQuote.mockImplementation(async (symbol) => (
      { symbol, name: symbol, dividendPerShare: 3, dividendYield: 0.01 }
    ));
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    await api.fillQuotes([
      { symbol: 'INFY', quantity: 20 },
      { symbol: 'WIPRO', quantity: 8 },
    ], 'kite');

    expect(fetchDividendQuote.mock.calls.map(([symbol]) => symbol)).toEqual(['WIPRO']);
    expect(savePortfolioDividends).toHaveBeenCalled();
    for (const [, body] of savePortfolioDividends.mock.calls) {
      expect(body.dividends.INFY).toEqual({ quantity: 20, perShare: 2, yearly: 40 });
      expect(body.dividends.SOLD).toBeUndefined();
    }
    for (const [, stored] of idbPut.mock.calls) {
      if (!stored?.dividends) continue;
      expect(stored.dividends.INFY).toEqual({ quantity: 20, perShare: 2, yearly: 40 });
      expect(stored.dividends.SOLD).toBeUndefined();
    }
    const saved = savePortfolioDividends.mock.calls.at(-1)[1];
    expect(saved.dividends.WIPRO).toEqual({ quantity: 8, perShare: 3, yearly: 24 });
    expect(saved.totalYearly).toBe(64);
  });

  it('rescales a reduced quantity without waiting for a quote retry', async () => {
    idbGet.mockResolvedValue({
      key: 'reference',
      savedAt: Date.now(),
      dividendPerShare: { WIPRO: 2 },
      dividends: { WIPRO: { quantity: 10, perShare: 2, yearly: 20 } },
      quoted: { WIPRO: true },
      events: [],
    });
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    await api.fillQuotes([{ symbol: 'WIPRO', quantity: 3 }], 'kite');
    expect(fetchDividendQuote).not.toHaveBeenCalled();
    expect(api.reference.value.dividends.WIPRO).toEqual({ quantity: 3, perShare: 2, yearly: 6 });
    const saved = savePortfolioDividends.mock.calls.at(-1)[1];
    expect(saved.dividends.WIPRO).toEqual({ quantity: 3, perShare: 2, yearly: 6 });
  });

  it('does not re-quote an owed stock once it has a saved row, and forgets owed stocks that were sold', async () => {
    idbGet.mockResolvedValue({
      key: 'reference',
      savedAt: Date.now(),
      dividendPerShare: { WIPRO: 2 },
      dividends: { WIPRO: { quantity: 10, perShare: 2, yearly: 20 } },
      quoted: {},
      owedQuotes: { WIPRO: true, SOLD: true },
      events: [],
    });
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    await api.fillQuotes([{ symbol: 'WIPRO', quantity: 15 }], 'kite');

    expect(fetchDividendQuote).not.toHaveBeenCalled();
    expect(api.reference.value.dividends.WIPRO).toEqual({ quantity: 15, perShare: 2, yearly: 30 });
    expect(api.reference.value.owedQuotes).toEqual({});
    const saved = savePortfolioDividends.mock.calls.at(-1)[1];
    expect(saved.dividends.WIPRO).toEqual({ quantity: 15, perShare: 2, yearly: 30 });
  });

  it('does not let a pending retry fill an older book after a newer one arrives', async () => {
    let limited = true;
    fetchDividendQuote.mockImplementation(async (symbol) => {
      if (symbol === 'WIPRO' && limited) {
        limited = false;
        const error = new Error('Too many requests');
        error.status = 429;
        throw error;
      }
      return { symbol, name: symbol, dividendPerShare: 2, dividendYield: 0.01 };
    });
    vi.useFakeTimers();
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    await api.load('kite');

    let releasePull;
    fetchPortfolioDividends
      .mockResolvedValueOnce({ dividends: {}, dividendPerShare: {}, quoted: {} })
      .mockImplementationOnce(() => new Promise((resolve) => { releasePull = resolve; }));
    const older = api.fillQuotes([{ symbol: 'INFY', quantity: 10 }, { symbol: 'WIPRO', quantity: 10 }], 'kite');
    await vi.advanceTimersByTimeAsync(0);
    const newer = api.fillQuotes([{ symbol: 'INFY', quantity: 50 }, { symbol: 'WIPRO', quantity: 50 }], 'kite');
    await vi.advanceTimersByTimeAsync(5_000);
    await older;
    releasePull({ dividends: {}, dividendPerShare: {}, quoted: {} });
    await vi.advanceTimersByTimeAsync(5_000);
    await newer;
    expect(api.reference.value.dividends.INFY.quantity).toBe(50);

    await vi.advanceTimersByTimeAsync(10 * 61_000);
    await vi.runAllTimersAsync();
    vi.useRealTimers();

    expect(api.reference.value.dividends.INFY).toEqual({ quantity: 50, perShare: 2, yearly: 100 });
    expect(api.reference.value.dividends.WIPRO).toEqual({ quantity: 50, perShare: 2, yearly: 100 });
  });

  it('keeps freshly filled rows when a server read that started earlier lands after them', async () => {
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    await api.load('kite');

    let releaseSlow;
    fetchPortfolioDividends
      .mockImplementationOnce(() => new Promise((resolve) => { releaseSlow = resolve; }))
      .mockResolvedValueOnce({ dividends: {}, dividendPerShare: {}, quoted: {} });
    const slowLoad = api.load('kite');
    await vi.waitFor(() => expect(releaseSlow).toBeTypeOf('function'));
    await api.fillQuotes([{ symbol: 'INFY', quantity: 20 }], 'kite');
    expect(api.reference.value.dividends.INFY.yearly).toBe(40);

    releaseSlow({
      dividends: { INFY: { quantity: 10, perShare: 2, yearly: 20 } },
      dividendPerShare: { INFY: 2 },
      quoted: { INFY: true },
      totalYearly: 20,
    });
    await slowLoad;

    expect(api.reference.value.dividends.INFY).toEqual({ quantity: 20, perShare: 2, yearly: 40 });
  });

  it('ignores a server read that starts while the rescaled book is still being sent', async () => {
    const old = {
      key: 'reference',
      savedAt: Date.now(),
      dividendPerShare: { INFY: 2, SOLD: 5 },
      dividends: {
        INFY: { quantity: 10, perShare: 2, yearly: 20 },
        SOLD: { quantity: 4, perShare: 5, yearly: 20 },
      },
      quoted: { INFY: true, SOLD: true },
      events: [],
    };
    let stored = old;
    idbGet.mockImplementation(async () => stored);
    idbPut.mockImplementation(async (_store, value) => { stored = value; });
    const serverOld = {
      dividends: old.dividends,
      dividendPerShare: old.dividendPerShare,
      quoted: old.quoted,
      totalYearly: 40,
    };
    fetchPortfolioDividends.mockResolvedValue(serverOld);
    const { usePortfolioReference } = await import('../usePortfolioReference.js');
    const api = usePortfolioReference();
    await api.load('kite');

    let releaseSave;
    savePortfolioDividends
      .mockResolvedValueOnce({ saved: true })
      .mockImplementationOnce(() => new Promise((resolve) => { releaseSave = resolve; }));
    const fill = api.fillQuotes([{ symbol: 'INFY', quantity: 20 }], 'kite');
    await vi.waitFor(() => expect(releaseSave).toBeTypeOf('function'));
    await api.load('kite');
    releaseSave({ saved: true });
    await fill;

    expect(api.reference.value.dividends.INFY).toEqual({ quantity: 20, perShare: 2, yearly: 40 });
    expect(api.reference.value.dividends.SOLD).toBeUndefined();
    expect(stored.dividends.INFY).toEqual({ quantity: 20, perShare: 2, yearly: 40 });
    expect(stored.dividends.SOLD).toBeUndefined();
  });
});
