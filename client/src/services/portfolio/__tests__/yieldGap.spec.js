import { describe, expect, it } from 'vitest';
import { missingYieldWhy } from '../yieldGap.js';

describe('missingYieldWhy', () => {
  it('names a dividend that is older than the year we count', () => {
    expect(missingYieldWhy(
      { symbol: 'nsdl.ns' },
      { date: '2025-09-19', amount: 2 },
      '2026-12-13',
    )).toEqual({ symbol: 'NSDL', date: '2025-09-19', amount: 2, stale: true });
  });

  it('keeps a payment inside the last year from being called old', () => {
    expect(missingYieldWhy(
      { symbol: 'NSDL' },
      { date: '2026-09-11', amount: 4 },
      '2026-12-13',
    ).stale).toBe(false);
  });

  it('says nothing was on file when there is no last dividend', () => {
    expect(missingYieldWhy({ symbol: 'NSDL' }, null, '2026-12-13')).toEqual({
      symbol: 'NSDL',
      date: '',
      amount: null,
      stale: false,
    });
  });
});
