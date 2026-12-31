import { describe, expect, it } from 'vitest';
import { lessonsFor } from '../lessons.js';

describe('lessonsFor', () => {
  it('explains a holding that is over the cap, in that holding’s share', () => {
    const [lesson] = lessonsFor({
      book: 'shares',
      rows: [{ id: 'INFY', symbol: 'INFY', name: 'Infosys', weight: 0.22, verb: 'large', pnl: 10 }],
    });
    expect(lesson.body).toBe('INFY is 22% of this book. Your cap is 7%. Next: open Holdings and look at the other 78%.');
    expect(lesson).toMatchObject({ step: 'holdings', stepLabel: 'Open holdings' });
  });

  it('explains dividend rupees and points at the ex-date when one is on file', () => {
    const [lesson] = lessonsFor({
      book: 'shares',
      rows: [{
        id: 'INFY',
        symbol: 'INFY',
        name: 'Infosys',
        weight: 0.04,
        dividendRupees: 18400,
        verb: 'lesson',
      }],
    }, {
      today:'2026-12-01',
      events: [{ symbol: 'INFY', kind: 'ex-dividend', date: '2026-12-20', label: 'Ex-dividend' }],
    });
    expect(lesson.body).toBe('Estimated annual income: ₹18,400 (provider estimate). This is not a guaranteed payment or the amount already received.');
    expect(lesson).toMatchObject({
      step: 'calendar',
      stepLabel: 'Add the ex-date',
      event: { date: '2026-12-20' },
    });
  });

  it('does not turn a saved zero dividend into the lesson', () => {
    const [lesson] = lessonsFor({
      book: 'shares',
      rows: [{
        id: 'TCS',
        symbol: 'TCS',
        name: 'TCS',
        weight: 0.04,
        dividendRupees: 0,
        breakEven: 0.2,
        verb: 'breakeven',
      }],
    });
    expect(lesson.body).toContain('is down');
  });

  it('explains a fund with the investor’s own XIRR', () => {
    const [lesson] = lessonsFor({
      book: 'funds',
      rows: [{
        id: 'M_AXIS',
        symbol: '',
        name: 'Axis Bluechip',
        weight: 0.04,
        xirr: 11,
        category: 'Equity',
        verb: 'return',
      }],
    });
    expect(lesson.body).toBe('Your XIRR is 11%. That is your return, not the fund’s advertised return. Next: compare it with Equity on the fund row.');
    expect(lesson).toMatchObject({ step: 'holdings', stepLabel: 'Open the fund row' });
  });

  it('returns no lessons for an empty book', () => {
    expect(lessonsFor({ book: 'shares', rows: [] })).toEqual([]);
  });
});
