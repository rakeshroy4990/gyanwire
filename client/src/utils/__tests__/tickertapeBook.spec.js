import { describe, expect, it } from 'vitest';
import { tickertapeBook, withBook } from '../tickertapeBook.js';

describe('tickertapeBook', () => {
  it('keeps shares as the default and on analyst pages', () => {
    expect(tickertapeBook({}, 'tickertape-mcp')).toBe('shares');
    expect(tickertapeBook({ book: 'funds' }, 'tickertape-holdings')).toBe('funds');
    expect(tickertapeBook({ book: 'funds' }, 'kite-analyst')).toBe('shares');
    expect(tickertapeBook({ book: 'funds' }, 'kite-history-share')).toBe('shares');
    expect(tickertapeBook({ book: 'funds' }, 'tickertape-history-share')).toBe('shares');
    expect(tickertapeBook({ book: 'other' }, 'kite-news')).toBe('shares');
  });

  it('carries the mutual-fund book on links and omits it for shares', () => {
    expect(withBook({ name: 'tickertape-news', query: { symbol: 'INFY' } }, 'shares')).toEqual({
      name: 'tickertape-news',
      query: { symbol: 'INFY' },
    });
    expect(withBook({ name: 'kite-holdings' }, 'funds')).toEqual({
      name: 'kite-holdings',
      query: { book: 'funds' },
    });
    expect(withBook('tickertape-learn', 'funds')).toEqual({
      name: 'tickertape-learn',
      query: { book: 'funds' },
    });
  });
});