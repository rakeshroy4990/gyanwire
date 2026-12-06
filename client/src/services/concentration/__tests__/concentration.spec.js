import { describe, expect, it } from 'vitest';
import { BENCHMARKS } from '../benchmark.js';
import { buildConcentration } from '../build.js';
import { clustersFromCorrelation } from '../clusters.js';
import { ledoitWolf } from '../risk.js';
import { sectorLimit } from '../sectors.js';

const NOW = new Date('2026-12-05T12:00:00+05:30');

function holding(symbol, value, extra = {}) {
  return { symbol, value, ...extra };
}

function build(holdings, extra = {}) {
  return buildConcentration({ holdings, now: NOW, ...extra });
}

describe('sector limits', () => {
  it('caps a large benchmark sector and lifts a small one off the flat percentage', () => {
    expect(sectorLimit(0.3223, 'balanced')).toBeCloseTo(0.4, 4);
    expect(sectorLimit(0.0649, 'balanced')).toBeCloseTo(0.1449, 4);
    expect(sectorLimit(0.02, 'balanced')).toBeCloseTo(0.1, 4);
    expect(sectorLimit(0.0649, 'conservative')).toBeLessThan(sectorLimit(0.0649, 'aggressive'));
  });
});

describe('sector map coverage', () => {
  it('keeps an unmapped symbol in the total and withholds the grade below 90% coverage', () => {
    const view = build([
      holding('HDFCBANK', 100),
      holding('ZZZUNKNOWN', 50),
    ]);
    expect(view.coverage).toMatchObject({ mapped: 1, total: 2, pct: 100 / 150 });
    const unclassified = view.sectors.find((sector) => sector.id === 'Unclassified');
    expect(unclassified.weight).toBeCloseTo(50 / 150, 6);
    expect(view.sectors.reduce((sum, sector) => sum + sector.weight, 0)).toBeCloseTo(1, 6);
    expect(view.score.grade).toBeNull();
    expect(view.headline).toMatch(/grade is withheld/i);
  });

  it('lets a manual override replace the lookup', () => {
    const view = build([holding('HDFCBANK', 100)], {
      overrides: { HDFCBANK: { sector: 'Healthcare', industry: 'Hospitals' } },
    });
    expect(view.sectors.find((sector) => sector.id === 'Healthcare').weight).toBeCloseTo(1, 6);
    expect(view.sectors.find((sector) => sector.id === 'Healthcare').holdings[0].industry).toBe('Hospitals');
  });
});

describe('name lens', () => {
  it('reports top weights, effective names, and how many names make half the book', () => {
    const rows = Array.from({ length: 10 }, (_, index) => holding(`N${index}`, 10));
    const view = build(rows.map((row, index) => (
      index === 0 ? holding('HDFCBANK', 10) : row
    )));
    expect(view.lenses.names.top1).toBeCloseTo(0.1, 6);
    expect(view.lenses.names.top5).toBeCloseTo(0.5, 6);
    expect(view.lenses.names.effectiveNames).toBeCloseTo(10, 6);
    expect(view.lenses.names.namesForHalf).toBe(5);
    expect(view.headline).toMatch(/top 5 stocks are 50% of your portfolio/);
  });

  it('uses a 12% cap for index heavyweights and 10% for everyone else', () => {
    const heavy = build([holding('HDFCBANK', 11), holding('INFY', 89)], { settings: { benchmark: 'nifty50' } });
    expect(heavy.lenses.names.flags.map((row) => row.symbol)).not.toContain('HDFCBANK');
    const overHeavy = build([holding('HDFCBANK', 13), holding('INFY', 87)], { settings: { benchmark: 'nifty50' } });
    expect(overHeavy.lenses.names.flags.map((row) => row.symbol)).toContain('HDFCBANK');
    const ordinary = build([holding('INFY', 11), holding('HDFCBANK', 89)]);
    expect(ordinary.lenses.names.flags.map((row) => row.symbol)).toContain('INFY');
  });
});

describe('sector status fixtures', () => {
  it('marks a bank-heavy book over the financials limit and a matched book inside it', () => {
    const heavy = build([
      holding('HDFCBANK', 30),
      holding('ICICIBANK', 25),
      holding('SBIN', 20),
      holding('AXISBANK', 15),
      holding('KOTAKBANK', 10),
    ]);
    const financials = heavy.sectors.find((sector) => sector.id === 'Financial Services');
    expect(financials.status).toBe('OVER');
    expect(heavy.score.grade).toBe('Highly concentrated');

    const matched = build([
      holding('HDFCBANK', 8),
      holding('ICICIBANK', 8),
      holding('SBIN', 8),
      holding('AXISBANK', 8.23),
      holding('INFY', 6.49),
      holding('HINDUNILVR', 5.3),
      holding('SUNPHARMA', 7.36),
      holding('MARUTI', 7.35),
      holding('RELIANCE', 6.78),
      holding('SIEMENS', 6.61),
      holding('BHARTIARTL', 3.83),
      holding('TATASTEEL', 3.89),
      holding('NTPC', 3.1),
      holding('TRENT', 4.1),
      holding('TITAN', 2.64),
      holding('ULTRACEMCO', 1.87),
      holding('PIDILITIND', 1.84),
      holding('DLF', 1.48),
      holding('LT', 2.7),
      holding('ADANIPORTS', 2.05),
    ]);
    expect(matched.sectors.find((sector) => sector.id === 'Financial Services').status).not.toBe('OVER');
    expect(matched.score.total).toBeGreaterThanOrEqual(60);
    expect(matched.score.grade).not.toBeNull();
  });

  it('grades a five-stock book and an empty book without inventing a split', () => {
    const five = build([
      holding('INFY', 20),
      holding('TCS', 20),
      holding('HCLTECH', 20),
      holding('WIPRO', 20),
      holding('TECHM', 20),
    ]);
    expect(five.coverage.pct).toBeCloseTo(1, 6);
    expect(five.score.grade).toBe('Highly concentrated');
    expect(five.lenses.names.effectiveNames).toBeCloseTo(5, 6);
    expect(five.headline).toMatch(/top 5 stocks are 100% of your portfolio/);

    const empty = build([]);
    expect(empty.score.grade).toBeNull();
    expect(empty.sectors).toEqual([]);
    expect(empty.headline).toMatch(/no holding/i);
  });

  it('withholds the grade when every symbol is missing from the sector map', () => {
    const view = build([holding('NOMAP1', 40), holding('NOMAP2', 60)]);
    expect(view.coverage.pct).toBe(0);
    expect(view.sectors.find((sector) => sector.id === 'Unclassified').weight).toBe(1);
    expect(view.sectors.filter((sector) => sector.weight > 0).map((sector) => sector.id)).toEqual(['Unclassified']);
    expect(view.score.grade).toBeNull();
  });
});

describe('risk clusters', () => {
  it('puts a known correlated pair in one cluster and leaves an independent name out', () => {
    const matrix = [
      [1, 0.9, 0.1],
      [0.9, 1, 0.05],
      [0.1, 0.05, 1],
    ];
    const clusters = clustersFromCorrelation(['A', 'B', 'C'], matrix, [0.2, 0.2, 0.6]);
    expect(clusters).toHaveLength(2);
    const pair = clusters.find((cluster) => cluster.members.includes('A'));
    expect(pair.members).toEqual(expect.arrayContaining(['A', 'B']));
    expect(pair.members).not.toContain('C');
    expect(pair.avgCorr).toBeGreaterThan(0.6);
  });

  it('shrinks a sample covariance toward the diagonal and keeps it symmetric', () => {
    const returns = [
      [1, 1, -1],
      [1, -1, 1],
      [-1, 1, 1],
      [0.5, 0.4, -0.2],
      [-0.3, 0.8, 0.1],
      [0.2, -0.6, 0.7],
    ];
    const { covariance, shrinkage } = ledoitWolf(returns);
    expect(shrinkage).toBeGreaterThan(0);
    expect(shrinkage).toBeLessThanOrEqual(1);
    expect(covariance[0][1]).toBeCloseTo(covariance[1][0], 8);
    expect(Math.abs(covariance[0][1])).toBeLessThan(Math.abs(sampleCov(returns)[0][1]));
  });
});

describe('what to add', () => {
  it('ranks a low-correlation sector above a sector that moves with the book', () => {
    const view = build([
      holding('HDFCBANK', 40),
      holding('ICICIBANK', 30),
      holding('SBIN', 30),
    ]);
    const healthcare = view.candidates.find((row) => row.sector === 'Healthcare');
    const metals = view.candidates.find((row) => row.sector === 'Metals & Mining');
    expect(healthcare.diversifier).toBeGreaterThan(metals.diversifier);
    expect(healthcare.breakdown.decorrelation).toBeGreaterThan(metals.breakdown.decorrelation);
    expect(healthcare.path).toMatch(/sector index fund/i);
    expect(healthcare.tranches).toHaveLength(3);
    expect(healthcare.tranches.reduce((sum, step) => sum + step.weight, 0)).toBeCloseTo(
      Math.min(BENCHMARKS.nifty500.weights.Healthcare, 0.05),
      4,
    );
    expect(view.gaps.some((gap) => gap.sector === 'Healthcare' && gap.yours === 0)).toBe(true);
  });

  it('halves the sector penalty when the tilt is marked intentional and says the evidence is missing', () => {
    const holdings = [
      holding('INFY', 40),
      holding('TCS', 40),
      holding('HDFCBANK', 20),
    ];
    const plain = build(holdings);
    const marked = build(holdings, { settings: { intent: { 'Information Technology': true } } });
    const score = (view) => view.score.pillars.find((pillar) => pillar.key === 'sectors').score;
    expect(score(marked)).toBeGreaterThan(score(plain));
    const verdict = marked.sectors.find((sector) => sector.id === 'Information Technology').verdict;
    expect(verdict.deliberate).toBe(true);
    expect(verdict.text).toMatch(/not on file/i);
    expect(verdict.text).toMatch(/cost about/i);
  });
});

describe('stress and rebalance', () => {
  it('estimates a market drop from betas and a sector shock from weight', () => {
    const view = build([
      holding('HDFCBANK', 40000, { beta: 1.2 }),
      holding('INFY', 60000, { beta: 0.8 }),
    ]);
    const market = view.stress.find((row) => row.id === 'nifty-10');
    expect(market.impactPct).toBeCloseTo(-(0.4 * 1.2 + 0.6 * 0.8) * 0.1, 6);
    expect(market.impactRs).toBeCloseTo(100000 * market.impactPct, 4);
    const banks = view.stress.find((row) => row.id === 'financials-15');
    expect(banks.impactPct).toBeCloseTo(-0.4 * 0.15, 6);
    expect(view.stress.find((row) => row.id === 'inr-5').assessed).toBe(false);
    expect(view.notAssessed.join(' ')).toMatch(/INR/i);
  });

  it('trades only past the drift band, caps turnover, and sells the loss lot first', () => {
    const quiet = build([
      holding('HDFCBANK', 34.23),
      holding('INFY', 65.77),
    ]);
    const financialsTrade = quiet.rebalance.trades.find((trade) => trade.sector === 'Financial Services');
    expect(financialsTrade).toBeUndefined();

    const wild = build(Array.from({ length: 1 }, () => holding('INFY', 100000)));
    expect(wild.rebalance.turnoverPct).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(wild.rebalance.turnoverPct).toBeGreaterThan(0);

    const dusty = build([
      holding('HDFCBANK', 7246),
      holding('INFY', 12754),
    ]);
    expect(dusty.rebalance.trades.filter((trade) => trade.sector === 'Financial Services')).toEqual([]);

    const taxed = build([
      holding('INFY', 2_000_000, {
        price: 100,
        lots: [
          { id: 'loss', quantity: 100, cost: 150, boughtOn: '2020-01-01' },
          { id: 'gain', quantity: 5000, cost: 10, boughtOn: '2020-01-01' },
          { id: 'short', quantity: 14900, cost: 80, boughtOn: '2026-06-01' },
        ],
      }),
    ], { settings: { riskProfile: 'balanced' } });
    const sells = taxed.rebalance.trades.filter((trade) => trade.side === 'sell' && trade.symbol === 'INFY');
    expect(sells[0].lotId).toBe('loss');
    expect(sells.some((trade) => trade.lotId === 'gain')).toBe(true);
    expect(taxed.rebalance.taxEstimate).toBeGreaterThan(0);
    expect(taxed.rebalance.taxEstimate).toBeLessThan(sells.reduce((sum, trade) => sum + Math.max(0, trade.gain), 0));
  });
});

function sampleCov(returns) {
  const t = returns.length;
  const n = returns[0].length;
  const mean = Array(n).fill(0);
  for (const row of returns) row.forEach((value, index) => { mean[index] += value; });
  mean.forEach((_, index) => { mean[index] /= t; });
  const cov = Array.from({ length: n }, () => Array(n).fill(0));
  for (const row of returns) {
    for (let i = 0; i < n; i += 1) {
      for (let j = i; j < n; j += 1) cov[i][j] += (row[i] - mean[i]) * (row[j] - mean[j]);
    }
  }
  for (let i = 0; i < n; i += 1) {
    for (let j = i; j < n; j += 1) {
      cov[i][j] /= t;
      cov[j][i] = cov[i][j];
    }
  }
  return cov;
}
