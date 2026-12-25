import { describe, expect, it } from 'vitest';
import { buildBookFacts } from '../bookFacts.js';

describe('buildBookFacts', () => {
  it('returns an empty book when nothing is priced', () => {
    expect(buildBookFacts({ book: 'shares', rows: [] })).toEqual({
      book: 'shares',
      empty: true,
      rows: [],
      dayRupees: null,
      dividendRupees: null,
      dividendSkipped: 0,
    });
  });

  it('leaves dividend rupees null when a yield is missing and still names one verb', () => {
    const facts = buildBookFacts({
      book: 'shares',
      cap: 1,
      rows: [
        { symbol: 'INFY', quantity: 1, price: 100, pnl: 10, dayChange: 30, dividendYield: 0.02 },
        { symbol: 'TCS', quantity: 1, price: 100, pnl: -20, dayChange: 1 },
      ],
    });

    expect(facts.empty).toBe(false);
    expect(facts.dividendRupees).toBe(2);
    expect(facts.dividendSkipped).toBe(1);
    expect(facts.dayRupees).toBe(31);

    const infy = facts.rows.find((row) => row.symbol === 'INFY');
    const tcs = facts.rows.find((row) => row.symbol === 'TCS');
    expect(infy).toMatchObject({
      weight: 0.5,
      pnl: 10,
      dayRupees: 30,
      dividendRupees: 2,
      verb: 'moved',
      verbLabel: 'Read what moved it',
      step: 'news',
    });
    expect(tcs).toMatchObject({
      dividendRupees: null,
      dayRupees: 1,
      verb: 'breakeven',
      verbLabel: 'See what break-even means',
      step: 'learn',
    });
    expect(tcs.breakEven).toBeCloseTo(0.2);
  });

  it('shows the saved yearly dividend when a yield is missing, including zero', () => {
    const saved = buildBookFacts({
      book: 'shares',
      dividends: {
        TCS: { quantity: 1, perShare: 20, yearly: 20 },
        NSDL: { quantity: 8, perShare: 0, yearly: 0 },
      },
      rows: [
        { symbol: 'TCS', quantity: 1, price: 100, pnl: -20, dayChange: 1 },
        { symbol: 'NSDL', quantity: 8, price: 50, pnl: 1 },
      ],
    });
    expect(saved.rows.find((row) => row.symbol === 'TCS').dividendRupees).toBe(20);
    expect(saved.rows.find((row) => row.symbol === 'NSDL').dividendRupees).toBe(0);
    expect(saved.dividendRupees).toBe(20);
    expect(saved.dividendSkipped).toBe(0);

    const fromRate = buildBookFacts({
      book: 'shares',
      dividendPerShare: { INFY: 18 },
      rows: [{ symbol: 'INFY', quantity: 10, price: 100, pnl: 1 }],
    });
    expect(fromRate.rows[0].dividendRupees).toBe(180);
  });

  it('uses the current quantity and saved per-share when the saved quantity is stale', () => {
    const facts = buildBookFacts({
      book: 'shares',
      dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
      rows: [{ symbol: 'INFY', quantity: 4, price: 500, pnl: 0 }],
    });
    expect(facts.rows[0].dividendRupees).toBe(72);
  });

  it('keeps the saved dividend when a yield is also on file', () => {
    const facts = buildBookFacts({
      book: 'shares',
      dividendYields: { INFY: 0.5 },
      dividends: { INFY: { quantity: 2, perShare: 18, yearly: 36 } },
      rows: [{ symbol: 'INFY', quantity: 2, price: 500, pnl: 0 }],
    });
    expect(facts.rows[0].dividendRupees).toBe(36);
  });

  it('uses the yield map and prefers the cap verb over the day’s move', () => {
    const facts = buildBookFacts({
      book: 'shares',
      dividendYields: { INFY: 0.02 },
      rows: [
        { symbol: 'INFY', quantity: 2, price: 500, pnl: 100, dayChange: 40 },
      ],
    });
    expect(facts.rows[0]).toMatchObject({
      value: 1000,
      weight: 1,
      dividendRupees: 20,
      verb: 'large',
      verbLabel: 'See why this is large',
      step: 'learn',
    });
  });

  it('reads a fund as share of the fund book, with XIRR and category and no day move', () => {
    const facts = buildBookFacts({
      book: 'funds',
      cap: 1,
      rows: [
        {
          id: 'M_AXIS',
          name: 'Axis Bluechip',
          category: 'Equity',
          invested: 400,
          current: 420,
          pnl: 20,
          xirr: 11,
        },
      ],
    });
    expect(facts.dayRupees).toBeNull();
    expect(facts.dividendRupees).toBeNull();
    expect(facts.dividendSkipped).toBe(0);
    expect(facts.rows[0]).toMatchObject({
      id: 'M_AXIS',
      name: 'Axis Bluechip',
      category: 'Equity',
      xirr: 11,
      weight: 1,
      pnl: 20,
      dayRupees: null,
      dividendRupees: null,
      verb: 'return',
      verbLabel: 'See what this return means',
      step: 'learn',
    });
  });

  it('calls a fund that is most of the book large', () => {
    const facts = buildBookFacts({
      book: 'funds',
      rows: [
        { id: 'M_BIG', name: 'Big Fund', category: 'Equity', current: 950, invested: 800, pnl: 150, xirr: 12 },
        { id: 'M_SMALL', name: 'Small Fund', category: 'Debt', current: 50, invested: 80, pnl: -30, xirr: 4 },
      ],
    });
    expect(facts.rows.find((row) => row.id === 'M_BIG').verb).toBe('large');
    expect(facts.rows.find((row) => row.id === 'M_SMALL').verb).toBe('breakeven');
  });

  it('exposes quantity and bought price (averagePrice) on share rows', () => {
    const facts = buildBookFacts({
      book: 'shares',
      rows: [
        { symbol: 'INFY', quantity: 5, average: 1400, price: 1500, pnl: 500 },
        { symbol: 'TCS', quantity: 2, price: 3500, pnl: 200 },
      ],
    });
    expect(facts.rows.find((row) => row.symbol === 'INFY')).toMatchObject({
      quantity: 5,
      averagePrice: 1400,
    });
    expect(facts.rows.find((row) => row.symbol === 'TCS')).toMatchObject({
      quantity: 2,
      averagePrice: 3400,
    });
  });
});
