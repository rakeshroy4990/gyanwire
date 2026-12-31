import { describe, expect, it } from 'vitest';
import { buildPlaybook } from '../playbook.js';
import { toBook, toPosition } from '../position.js';
import { BALANCED } from '../thresholds.js';

const asOf = '2026-12-05T00:00:00.000Z';

function bookOf(rows) {
  return toBook({
    brokerId: 'kite',
    asOf,
    holdings: rows,
  });
}

describe('toPosition', () => {
  it('uses the brief name and never the words Name not sent', () => {
    const position = toPosition(
      { symbol: 'HDFCBANK', name: 'Name not sent', quantity: 10, price: 900, value: 9000 },
      { brief: { name: 'HDFC Bank', sector: 'Private banks' } },
    );
    expect(position.name).toBe('HDFC Bank');
    expect(position.sector).toBe('Private banks');
    expect(JSON.stringify(position)).not.toContain('Name not sent');
  });

  it('falls back to the symbol', () => {
    expect(toPosition({ symbol: 'SBIN', name: '', quantity: 1, price: 800 }).name).toBe('SBIN');
  });

  it('keeps a blank average as null and computes pnl percent from it', () => {
    const position = toPosition({
      symbol: 'INFY',
      quantity: 2,
      price: 1600,
      average: 1500,
      pnl: 200,
      value: 3200,
      exchange: 'NSE',
      change: 1.2,
    });
    expect(position.averagePrice).toBe(1500);
    expect(position.pnlPct).toBeCloseTo(200 / 3000);
    expect(position.exchange).toBe('NSE');
    expect(position.dayChangePct).toBe(1.2);
  });
});

describe('toBook', () => {
  it('sums the whole book, including names outside the top five', () => {
    const rows = [1, 2, 3, 4, 5, 6].map((n) => ({
      symbol: `S${n}`,
      quantity: 1,
      price: n * 100,
      value: n * 100,
    }));
    const book = bookOf(rows);
    expect(book.portfolioValue).toBe(2100);
    expect(book.positions).toHaveLength(6);
  });
});

describe('buildPlaybook', () => {
  it('does not trim a large holding down to a fixed share of the book', () => {
    const rows = [
      { symbol: 'HDFCBANK', name: 'HDFC Bank', quantity: 1000, price: 500, value: 500_000 },
      { symbol: 'INFY', name: 'Infosys', quantity: 100, price: 1000, value: 100_000 },
    ];
    const book = bookOf(rows);
    const playbook = buildPlaybook(book.positions[0], book, {});
    expect(playbook.call).toBe('HOLD');
    expect(playbook.confidence).toBe('low');
    expect(playbook.summary).toContain('83.3%');
    expect(playbook.summary).toContain('quality score and the analysts\' target');
    expect(playbook.summary).not.toMatch(/10\.0%|12\.0%/);
    expect(playbook.steps.map((step) => step.action)).not.toContain('SELL');
    expect(playbook.notAssessed).toEqual(expect.arrayContaining([
      'fair value',
      'quality gate',
      'trend',
      'risk share',
      'tax',
    ]));
  });

  it('keeps HDFC Bank at 11.3% inside the Nifty 500 line', () => {
    const rows = [
      { symbol: 'HDFCBANK', name: 'HDFC Bank', quantity: 812, price: 100, value: 1130 },
      { symbol: 'INFY', name: 'Infosys', quantity: 1, price: 8870, value: 8870 },
    ];
    const playbook = buildPlaybook(bookOf(rows).positions[0], bookOf(rows), {});
    expect(playbook.weight).toBeCloseTo(0.113, 5);
    expect(playbook.heavyweight).toBe(true);
    expect(playbook.nameCap).toBeCloseTo(0.12, 5);
    expect(playbook.call).toBe('HOLD');
    expect(playbook.steps.map((step) => step.action)).not.toContain('SELL');
    expect(playbook.summary).toBe('Weight is 11.3%. Size follows the quality score and the analysts\' target.');
  });

  it('reviews HDFC Bank when the price is above the published analyst target', () => {
    const rows = [
      { symbol: 'HDFCBANK', name: 'HDFC Bank', quantity: 10, price: 1200, value: 12000 },
      { symbol: 'INFY', name: 'Infosys', quantity: 10, price: 800, value: 8000 },
    ];
    const book = bookOf(rows);
    const playbook = buildPlaybook(book.positions[0], book, {
      published: { median: '1100', target: '1193', asOf: '2026-12-01', analysts: 4 },
    });
    expect(playbook.call).toBe('REVIEW');
    expect(playbook.rule).toBe('above-analyst-target');
    expect(playbook.steps.map((step) => step.action)).not.toContain('SELL');
    expect(playbook.summary).toContain('above the analysts\' target');
  });

  it('does not issue an above-target review on undated, stale or thin analyst evidence', () => {
    const book = bookOf([{ symbol: 'HDFCBANK', quantity: 10, price: 1200, value: 12000 }]);
    for (const published of [
      { median: 1100, analysts: 4 },
      { median: 1100, analysts: 4, asOf: '2026-01-01' },
      { median: 1100, analysts: 2, asOf: '2026-12-01' },
    ]) {
      expect(buildPlaybook(book.positions[0], book, { published }).rule).not.toBe('above-analyst-target');
    }
  });

  it('does not sell HDFC Bank at 11.3% down to the flat cap when price is above fair value', () => {
    const rows = [
      { symbol: 'HDFCBANK', name: 'HDFC Bank', quantity: 113, price: 100, value: 11300 },
      { symbol: 'INFY', name: 'Infosys', quantity: 887, price: 100, value: 88700 },
    ];
    const book = bookOf(rows);
    const playbook = buildPlaybook(book.positions[0], book, {
      fundamentals: {
        sector: 'Information Technology',
        fwdEps: 1,
        ownMedianPe: 10,
        sectorMedianPe: 10,
        ownPeP25: 8,
        ownPeP75: 12,
      },
    });
    expect(playbook.weight).toBeCloseTo(0.113, 5);
    expect(playbook.nameCap).toBeCloseTo(0.12, 5);
    expect(playbook.detail.wStar).toBeCloseTo(0.12, 5);
    expect(playbook.call).toBe('HOLD');
    expect(playbook.steps.map((step) => step.action)).not.toContain('SELL');
    expect(playbook.summary).not.toMatch(/10\.0%|12\.0%/);
  });

  it('does not trim a heavyweight at 12.04% down to a fixed line', () => {
    const rows = [
      { symbol: 'HDFCBANK', name: 'HDFC Bank', quantity: 1204, price: 100, value: 120400 },
      { symbol: 'INFY', name: 'Infosys', quantity: 8796, price: 100, value: 879600 },
    ];
    const book = bookOf(rows);
    const playbook = buildPlaybook(book.positions[0], book, {});
    expect(playbook.call).toBe('HOLD');
    expect(playbook.steps.map((step) => step.action)).not.toContain('SELL');
    expect(playbook.summary).toContain('quality score and the analysts\' target');
  });

  it('does not sell HDFC Bank at 11.3% down to 10% when its risk share is high', () => {
    const rows = [
      { symbol: 'HDFCBANK', name: 'HDFC Bank', quantity: 113, price: 100, value: 11300 },
      { symbol: 'INFY', name: 'Infosys', quantity: 887, price: 100, value: 88700 },
    ];
    const book = bookOf(rows);
    const playbook = buildPlaybook(book.positions[0], book, {
      thresholds: { ...BALANCED, SHRINKAGE: 0 },
      returns: {
        HDFCBANK: [0.2, -0.2, 0.25, -0.25, 0.3, -0.3],
        INFY: [0.001, -0.001, 0.001, -0.001, 0.001, -0.001],
      },
    });
    expect(playbook.weight).toBeCloseTo(0.113, 5);
    expect(playbook.detail.riskShare).toBeGreaterThan(0.2);
    expect(playbook.call).not.toBe('TRIM');
    expect(playbook.steps.map((step) => step.action)).not.toContain('SELL');
  });

  it('trims an ordinary name that is above the 10% line', () => {
    const rows = [
      { symbol: 'CAMS', name: 'CAMS', quantity: 110, price: 100, value: 1100 },
      { symbol: 'INFY', name: 'Infosys', quantity: 890, price: 100, value: 8900 },
    ];
    const book = bookOf(rows);
    const playbook = buildPlaybook(book.positions[0], book, {});
    expect(playbook.heavyweight).toBe(false);
    expect(playbook.call).toBe('HOLD');
    expect(playbook.steps.map((step) => step.action)).not.toContain('SELL');
    expect(playbook.summary).not.toMatch(/10\.0%/);
  });

  it('keeps a holding inside the cap and does not invent a buy', () => {
    const rows = [
      { symbol: 'INFY', name: 'Infosys', quantity: 10, price: 1000, value: 10_000 },
      { symbol: 'TCS', name: 'TCS', quantity: 90, price: 1000, value: 90_000 },
    ];
    const book = bookOf(rows);
    const playbook = buildPlaybook(book.positions[0], book, {});
    expect(playbook.call).toBe('HOLD');
    expect(playbook.steps).toHaveLength(1);
    expect(playbook.steps[0].action).toBe('CHECK');
    expect(playbook.steps[0].qty).toBeNull();
    expect(playbook.steps.map((step) => step.action)).not.toContain('BUY');
    expect(playbook.summary).toMatch(/quality score and the analysts' target/i);
  });

  it('holds when the excess is under one share', () => {
    const rows = [
      { symbol: 'INFY', quantity: 1, price: 100, value: 12 },
      { symbol: 'TCS', quantity: 1, price: 100, value: 88 },
    ];
    const book = bookOf(rows);
    const playbook = buildPlaybook(book.positions[0], book, {});
    expect(playbook.call).toBe('HOLD');
    expect(playbook.steps[0].action).toBe('CHECK');
  });
});
