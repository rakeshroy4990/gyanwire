import { describe, expect, it } from 'vitest';
import { buildPlaybook } from '../playbook.js';
import { toBook, toPosition } from '../position.js';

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
  it('trims a 12% holding toward the 10% cap in three dated steps', () => {
    const rows = [
      { symbol: 'HDFCBANK', name: 'HDFC Bank', quantity: 1000, price: 500, value: 500_000 },
      { symbol: 'INFY', name: 'Infosys', quantity: 100, price: 1000, value: 100_000 },
    ];
    const book = bookOf(rows);
    const playbook = buildPlaybook(book.positions[0], book, {});
    expect(playbook.call).toBe('TRIM');
    expect(playbook.confidence).toBe('low');
    expect(playbook.summary).toContain('83.3%');
    expect(playbook.summary).toContain('10.0%');
    expect(playbook.steps.map((step) => step.action)).toEqual(['SELL', 'SELL', 'SELL']);
    expect(playbook.steps.reduce((sum, step) => sum + step.qty, 0)).toBe(880);
    expect(playbook.steps[0].trigger).toEqual({ type: 'now', value: null });
    expect(playbook.steps[1].trigger.type).toBe('date');
    expect(playbook.steps[0].qty).toBeGreaterThan(0);
    expect(playbook.steps[0].cancelIf).toMatch(/cap/i);
    expect(playbook.notAssessed).toEqual(expect.arrayContaining([
      'fair value',
      'quality gate',
      'trend',
      'risk share',
      'tax',
    ]));
    expect(playbook.thresholds.W_CAP).toBe(0.10);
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
    expect(playbook.summary).toMatch(/not assessed/i);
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
