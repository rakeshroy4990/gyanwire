import { describe, expect, it, vi } from 'vitest';
import { summarizePortfolioHoldings } from '../deepAnalysisHoldings.js';
import { resolveDeepAnalysisSearch } from '../deepAnalysisSearch.js';

describe('resolveDeepAnalysisSearch', () => {
  it('opens the unique NSE match for CUMMINSINDIA', async () => {
    const resolveSymbols = vi.fn().mockResolvedValue({
      unique: true,
      matches: [{ symbol: 'CUMMINSIND', companyName: 'Cummins India Limited' }],
    });
    const result = await resolveDeepAnalysisSearch({
      query: 'CUMMINSINDIA',
      portfolioSummary: summarizePortfolioHoldings([]),
      resolveSymbols,
    });
    expect(resolveSymbols).toHaveBeenCalledWith('CUMMINSINDIA');
    expect(result).toEqual({
      kind: 'unique',
      symbol: 'CUMMINSIND',
      companyName: 'Cummins India Limited',
      matches: [{ symbol: 'CUMMINSIND', companyName: 'Cummins India Limited' }],
    });
  });

  it('returns a pick list when Tata Motors is not unique', async () => {
    const matches = [
      { symbol: 'TMCV', companyName: 'Tata Motors Limited' },
      { symbol: 'TMPV', companyName: 'Tata Motors Passenger Vehicles Limited' },
    ];
    const result = await resolveDeepAnalysisSearch({
      query: 'Tata Motors',
      portfolioSummary: summarizePortfolioHoldings([]),
      resolveSymbols: vi.fn().mockResolvedValue({ unique: false, matches }),
    });
    expect(result.kind).toBe('pick');
    expect(result.symbol).toBe('');
    expect(result.matches).toEqual(matches);
  });

  it('uses a portfolio holding when the master has no result', async () => {
    const resolveSymbols = vi.fn();
    const result = await resolveDeepAnalysisSearch({
      query: 'Cummins India',
      portfolioSummary: summarizePortfolioHoldings([
        { symbol: 'CUMMINSIND', name: 'Cummins India', quantity: 2, price: 4000 },
      ]),
      resolveSymbols,
    });
    expect(resolveSymbols).toHaveBeenCalledWith('Cummins India');
    expect(result.kind).toBe('holding');
    expect(result.symbol).toBe('CUMMINSIND');
  });

  it('asks the page to sign in when resolve returns 403', async () => {
    const err = new Error('Access Denied');
    err.status = 403;
    await expect(resolveDeepAnalysisSearch({
      query: 'CUMMINSINDIA',
      portfolioSummary: summarizePortfolioHoldings([]),
      resolveSymbols: vi.fn().mockRejectedValue(err),
    })).rejects.toMatchObject({ status: 403 });
  });

  it('falls back to the typed ticker when resolve fails', async () => {
    const result = await resolveDeepAnalysisSearch({
      query: 'RELIANCE',
      portfolioSummary: summarizePortfolioHoldings([]),
      resolveSymbols: vi.fn().mockRejectedValue(new Error('network')),
    });
    expect(result).toEqual({
      kind: 'ticker',
      symbol: 'RELIANCE',
      companyName: '',
      matches: [],
    });
  });
});

describe('instrument identity', () => {
  it('02-D refuses to attach personal quantities to a ticker with conflicting ISINs', async () => {
    const summary = summarizePortfolioHoldings([
      { symbol: 'SAME', exchange: 'NSE', isin: 'TEST-ONE', quantity: 2, price: 100 },
      { symbol: 'SAME', exchange: 'BSE', isin: 'TEST-TWO', quantity: 5, price: 90 },
    ]);
    expect(summary.totalValue).toBe(650);
    expect(summary.bySymbol.SAME).toBeUndefined();
    const result = await resolveDeepAnalysisSearch({ query: 'SAME', portfolioSummary: summary });
    expect(result.kind).toBe('conflict');
  });

  it('02-D pools exchange aliases only when ISINs agree', async () => {
    const summary = summarizePortfolioHoldings([
      { symbol: 'SAME.NS', exchange: 'NSE', isin: 'TEST-ONE', quantity: 2, price: 100 },
      { symbol: 'SAME.BO', exchange: 'BSE', isin: 'TEST-ONE', quantity: 5, price: 90 },
    ]);
    const result = await resolveDeepAnalysisSearch({ query: 'SAME.BO', portfolioSummary: summary });
    expect(result.kind).toBe('holding');
    expect(summary.bySymbol.SAME.quantity).toBe(7);
  });
});

it('preserves exchange and series choices even when a portfolio symbol matches', async () => {
  const matches = ['NSE','BSE'].map((exchange, i) => ({ listingId: i+1, symbol: 'TEST', exchange, isin: 'INE000000001' }));
  const result = await resolveDeepAnalysisSearch({
    query: 'test',
    portfolioSummary: summarizePortfolioHoldings([{ symbol:'TEST', quantity:2, price:100 }]),
    resolveSymbols: async () => ({ unique:false, matches }),
  });
  expect(result).toMatchObject({ kind:'pick', matches });
});
