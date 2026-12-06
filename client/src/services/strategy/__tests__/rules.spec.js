import { describe, expect, it } from 'vitest';
import { runBacktest } from '../backtest.js';
import { buildPlaybook } from '../playbook.js';
import { toBook } from '../position.js';
import { qualityGate } from '../quality.js';
import { newsSignal } from '../news.js';
import { healthScore } from '../score.js';
import { sequenceActions } from '../sequence.js';
import { estimateSaleTax } from '../tax.js';
import { EQUITY_DELIVERY } from '../taxRates.js';
import { streetValue, triangulate } from '../valuation.js';

const asOf = '2026-12-05T00:00:00.000Z';

function book(rows) {
  return toBook({ brokerId: 'kite', asOf, holdings: rows });
}

describe('streetValue', () => {
  it('drops a stale target and an outlier, and ignores a lone mean', () => {
    const targets = [100, 102, 104, 106, 108, 200].map((price, index) => ({
      price,
      date: `2026-11-${String(index + 1).padStart(2, '0')}`,
    }));
    targets.push({ price: 50, date: '2025-01-01' });
    const street = streetValue(targets, asOf, 180);
    expect(street).not.toBeNull();
    expect(street.base).toBe(104);
    expect(streetValue([{ price: 100, date: '2026-12-01' }], asOf, 180)).toBeNull();
  });
});

describe('triangulate', () => {
  it('marks low confidence when methods disagree by more than 35%', () => {
    const targets = [100, 100, 100, 100, 100].map((price, index) => ({
      price,
      date: `2026-12-0${index + 1}`,
    }));
    const result = triangulate({
      targets,
      price: 100,
      asOf,
      fundamentals: {
        fwdEps: 10,
        ownMedianPe: 20,
        sectorMedianPe: 20,
        ownPeP25: 18,
        ownPeP75: 22,
        eps: 10,
        coe: 0.12,
        realisticGrowth: 0.04,
      },
    });
    expect(result.lowConfidence).toBe(true);
    expect(result.methods.map((row) => row.name)).toEqual(expect.arrayContaining(['street', 'multiples']));
  });
});

describe('qualityGate', () => {
  const bank = {
    sector: 'Private banks',
    creditCost: 1,
    creditCostMin: 0.4,
    creditCostMax: 1.5,
    nimChangeBp: 5,
    casaChangeBp: -20,
    car: 0.16,
    roa: 0.012,
  };

  it('fails a bank whose GNPA has risen for three quarters', () => {
    const gate = qualityGate('Private banks', { ...bank, gnpaRisingQuarters: 3 });
    expect(gate.passed).toBe(false);
    expect(gate.failed).toContain('GNPA trend');
  });

  it('skips a missing GNPA line', () => {
    const gate = qualityGate('Private banks', bank);
    expect(gate.skipped).toContain('GNPA trend');
    expect(gate.passed).toBe(true);
  });
});

describe('newsSignal', () => {
  it('gives price noise no weight and drops a near-duplicate', () => {
    const signal = newsSignal([
      { title: 'Infosys gains 3% but profit booking caps rally', source: 'Blog', publishedAt: asOf },
      { title: 'Infosys Q2 profit rises 10%', source: 'Mint', publishedAt: asOf },
      { title: 'Infosys Q2 profit rises 10 percent', source: 'Mint', publishedAt: asOf },
    ], asOf);
    expect(signal.headlines).toHaveLength(2);
    expect(signal.headlines[0].materiality).toBe(0);
    expect(signal.signal).toBeGreaterThan(0);
  });
});

describe('healthScore', () => {
  it('renormalizes when pillars are missing', () => {
    const score = healthScore({ valuation: 80, quality: 40 });
    expect(score.total).toBe(60);
    expect(score.points.trend).toBeNull();
  });
});

describe('estimateSaleTax', () => {
  it('uses FIFO and the dated rate record', () => {
    const result = estimateSaleTax([
      { quantity: 10, price: 100, acquiredOn: '2024-01-01' },
      { quantity: 10, price: 80, acquiredOn: '2026-06-01' },
    ], 10, 300, asOf, EQUITY_DELIVERY);
    expect(result.ltcg).toBe(2000);
    expect(result.tax).toBe(0);
    expect(result.note).toMatch(/1,25,000/);
  });

  it('says tax was not estimated when lots are missing', () => {
    expect(estimateSaleTax([], 10, 100, asOf).note).toBe('Tax impact not estimated.');
  });
});

describe('buildPlaybook with fundamentals', () => {
  it('reviews a bank that fails the gate even when the price looks cheap', () => {
    const held = book([
      { symbol: 'SBIN', name: 'State Bank of India', quantity: 8, price: 100, value: 800 },
      { symbol: 'INFY', name: 'Infosys', quantity: 92, price: 100, value: 9200 },
    ]);
    const playbook = buildPlaybook(held.positions[0], held, {
      fundamentals: {
        sector: 'PSU banks',
        gnpaRisingQuarters: 3,
        creditCost: 1,
        creditCostMin: 0.4,
        creditCostMax: 1.5,
        nimChangeBp: 0,
        casaChangeBp: 0,
        car: 0.15,
        roa: 0.012,
      },
    });
    expect(playbook.call).toBe('REVIEW');
    expect(playbook.notAssessed).not.toContain('quality gate');
    expect(playbook.steps[0].action).toBe('CHECK');
  });
});

describe('sequenceActions', () => {
  it('lists trims before adds', () => {
    const plan = sequenceActions([
      { symbol: 'INFY', call: 'ADD', steps: [{ action: 'BUY', approxValue: 1000 }] },
      { symbol: 'SBIN', call: 'TRIM', steps: [{ action: 'SELL', approxValue: 4000 }] },
    ]);
    expect(plan.sells.map((row) => row.symbol)).toEqual(['SBIN']);
    expect(plan.buys.map((row) => row.symbol)).toEqual(['INFY']);
    expect(plan.note).toMatch(/trims first/i);
  });
});

describe('runBacktest', () => {
  it('runs five years of a synthetic panel and reports return, drawdown, and turnover', () => {
    const length = 252 * 6;
    const dates = Array.from({ length }, (_, index) => {
      const date = new Date(Date.UTC(2020, 0, 1));
      date.setUTCDate(date.getUTCDate() + index);
      return date.toISOString().slice(0, 10);
    });
    const path = (seed) => {
      const prices = [100];
      for (let i = 1; i < length; i += 1) {
        const drift = 1 + (((i * seed) % 7) - 3) / 1000;
        prices.push(prices[i - 1] * drift);
      }
      return prices;
    };
    const result = runBacktest({ prices: { AAA: path(3), BBB: path(5) }, dates });
    expect(result.years).toBeGreaterThanOrEqual(5);
    expect(Number.isFinite(result.strategyReturn)).toBe(true);
    expect(Number.isFinite(result.buyHoldReturn)).toBe(true);
    expect(Number.isFinite(result.equalWeightReturn)).toBe(true);
    expect(result.maxDrawdown).toBeLessThanOrEqual(0);
    expect(result.turnover).toBeGreaterThan(0);
    expect(result.strategyReturnAfterTax).toBeLessThanOrEqual(result.strategyReturn);
  });
});
