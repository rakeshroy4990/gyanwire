import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  fundInsightRows,
  kiteSessionExpired,
  shareInsightRows,
  shouldReconnectAfterRefresh,
} from '../../../composables/usePortfolioInsights.js';
import { kiteAccount } from '../../../utils/kiteView.js';
import { buildBookFacts } from '../bookFacts.js';
import { portfolioInsights } from '../insights.js';
import { buildSummaryViewModel } from '../summaryViewModel.js';
import { measurePortfolio, rupeeWhole, xirr } from '../metrics.js';
import { pickPersonality } from '../personality.js';
import { presentStats, visibleMargins } from '../present.js';
import { loadPortfolioReference, referenceIsStale } from '../reference.js';
import { evaluateRules } from '../rules.js';
import { cashDeploymentScore, scorePortfolio } from '../score.js';
import { rememberVisit, visitDelta } from '../snapshot.js';
import { dividendEstimate, stressTest } from '../stress.js';

const sectors = [
  'Information technology',
  'Private banks',
  'Pharmaceuticals',
  'Automobiles',
  'Oil and gas',
  'Consumer staples',
  'Metals',
];

function holding(symbol, last, average, extra = {}) {
  return {
    symbol,
    quantity: 1,
    lastPrice: last,
    averagePrice: average,
    ...extra,
  };
}

function balancedBook() {
  const holdings = Array.from({ length: 21 }, (_, index) => holding(
    `H${String(index + 1).padStart(2, '0')}`,
    100,
    80,
    { sector: sectors[index % 7] },
  ));
  return { holdings, cash: 2100 / 9, watchlist: undefined, now: new Date('2026-12-05T12:00:00+05:30') };
}

function run(input) {
  return portfolioInsights({ watchlist: [], now: new Date('2026-12-05T12:00:00+05:30'), ...input });
}

describe('measurePortfolio', () => {
  it('makes holding weights sum to 1, reports HHI, and prices cash drag without treating cash as a holding', () => {
    const book = measurePortfolio([
      holding('AAA', 100, 100),
      holding('BBB', 300, 250),
    ], 100);
    expect(book.weightsSum).toBeCloseTo(1, 10);
    expect(book.rows.map((row) => row.weight)).toEqual([0.75, 0.25]);
    expect(book.effectiveN).toBeCloseTo(1.6, 5);
    expect(book.cashPct).toBeCloseTo(0.2, 5);
    expect(book.cashDragMonthly).toBeCloseTo(100 * 0.065 / 12, 6);
    expect(book.totalValue).toBe(500);
  });

  it('leaves cash null when margins did not arrive, and skips a holding with no price', () => {
    const book = measurePortfolio([
      { symbol: 'NOPRICE', quantity: 4 },
      holding('TCS', 100, 80),
    ], null);
    expect(book.cash).toBeNull();
    expect(book.cashPct).toBeNull();
    expect(book.cashDragMonthly).toBeNull();
    expect(book.rows.map((row) => row.symbol)).toEqual(['TCS']);
    expect(book.unpriced).toBe(1);
    expect(book.deepLosers).toEqual([]);
  });

  it('flags a holding down 25% and ignores one down 24%', () => {
    const book = measurePortfolio([
      holding('DEEP', 75, 100),
      holding('SOFT', 76, 100),
    ], null);
    expect(book.deepLosers.map((row) => row.symbol)).toEqual(['DEEP']);
  });

  it('solves a one-year 10% XIRR', () => {
    const rate = xirr([
      { date: '2025-01-01', amount: -10000 },
      { date: '2026-01-01', amount: 11000 },
    ]);
    expect(rate).toBeCloseTo(0.1, 5);
    const book = measurePortfolio([
      { ...holding('INFY', 11000, 10000), trades: [{ date: '2025-01-01', amount: -10000 }] },
    ], null, { now: new Date('2026-01-01T00:00:00Z') });
    expect(book.xirr).toBeCloseTo(0.1, 5);
  });
});

describe('rules', () => {
  function ruled(holdings, cash = null, extra = {}) {
    return evaluateRules(measurePortfolio(holdings, cash), { watchlist: [], ...extra });
  }

  it('credits profit breadth at 60% and skips a narrower book', () => {
    const good = ruled([holding('A', 110, 100), holding('B', 90, 100), holding('C', 120, 100)]);
    expect(good.good.map((item) => item.id)).toContain('profit-breadth');
    expect(good.good.find((item) => item.id === 'profit-breadth').text).toBe('2 of 3 holdings are in profit (66.7%)');
    const narrow = ruled([holding('A', 110, 100), holding('B', 90, 100), holding('C', 80, 100)]);
    expect(narrow.good.map((item) => item.id)).not.toContain('profit-breadth');
  });

  it('credits a largest holding at or under 7%', () => {
    const rows = Array.from({ length: 15 }, (_, index) => holding(`N${index}`, 100, 100, { sector: 'Metals' }));
    expect(ruled(rows).good.map((item) => item.id)).toContain('no-giant');
    expect(ruled([holding('BIG', 100, 100)]).good.map((item) => item.id)).not.toContain('no-giant');
  });

  it('credits seven sectors and an effective N of at least 20', () => {
    const { holdings, cash } = balancedBook();
    const result = ruled(holdings, cash);
    expect(result.good.find((item) => item.id === 'diversified').text).toBe('Spread across 7 sectors');
    expect(ruled([holding('ONLY', 100, 100, { sector: 'Metals' })]).good.map((item) => item.id)).not.toContain('diversified');
  });

  it('credits cash inside 5–15% and does not treat a missing cash figure as thin', () => {
    const rows = [holding('A', 100, 100), holding('B', 100, 100)];
    expect(ruled(rows, 20).good.map((item) => item.id)).toContain('cash-buffer');
    expect(ruled(rows, null).bad.map((item) => item.id)).not.toContain('thin-cash');
    expect(ruled(rows, null).bad.map((item) => item.id)).not.toContain('idle-cash');
  });

  it('names the top winners by rupee profit', () => {
    const result = ruled([
      holding('WIN', 150, 100),
      holding('FLAT', 100, 100),
      holding('LOSS', 90, 100),
    ]);
    expect(result.good.find((item) => item.id === 'top-winners').text).toContain('WIN');
    expect(result.good.find((item) => item.id === 'top-winners').symbols).toEqual(['WIN']);
  });

  it('credits a book with no deep loser', () => {
    expect(ruled([holding('A', 90, 100)]).good.map((item) => item.id)).toContain('low-drawdown');
    expect(ruled([holding('A', 70, 100)]).good.map((item) => item.id)).not.toContain('low-drawdown');
  });

  it('warns when one sector is at least 30%, and marks 40% as high', () => {
    const mild = ruled([
      holding('A', 30, 30, { sector: 'Private banks' }),
      holding('B', 24, 24, { sector: 'Metals' }),
      holding('C', 24, 24, { sector: 'Information technology' }),
      holding('D', 22, 22, { sector: 'Oil and gas' }),
    ]);
    const hit = mild.bad.find((item) => item.id === 'sector-concentration');
    expect(hit.text).toBe('Private banks is 30% of the book');
    expect(hit.severity).toBe('warn');
    const heavy = ruled([
      holding('A', 50, 40, { sector: 'Private banks' }),
      holding('B', 50, 40, { sector: 'Private banks' }),
    ]);
    expect(heavy.bad.find((item) => item.id === 'sector-concentration').severity).toBe('high');
  });

  it('warns when any holding is at least 10%', () => {
    const result = ruled([
      holding('HEAVY', 300, 100),
      ...Array.from({ length: 8 }, (_, index) => holding(`S${index}`, 80, 80)),
    ]);
    expect(result.bad.find((item) => item.id === 'single-stock').symbols).toEqual(['HEAVY']);
  });

  it('warns when the top 5 are at least half the book', () => {
    const rows = Array.from({ length: 6 }, (_, index) => holding(`T${index}`, index === 0 ? 50 : 10, 10));
    expect(ruled(rows).bad.map((item) => item.id)).toContain('top5-heavy');
    const wide = Array.from({ length: 21 }, (_, index) => holding(`W${index}`, 100, 100, { sector: sectors[index % 7] }));
    expect(ruled(wide).bad.map((item) => item.id)).not.toContain('top5-heavy');
  });

  it('asks for a review when three holdings are down more than 25%', () => {
    const result = ruled([
      holding('A', 70, 100),
      holding('B', 60, 100),
      holding('C', 50, 100),
      holding('D', 110, 100),
    ], null);
    const bad = result.bad.find((item) => item.id === 'deep-losers');
    expect(bad.text).toContain('3 holdings down more than 25%');
    expect(bad.text).toContain(rupeeWhole(120));
    expect(result.actions.find((item) => item.id === 'review-losers').symbols).toEqual(['A', 'B', 'C']);
  });

  it('flags a book where tiny positions are at least a quarter of the names', () => {
    const result = ruled([
      holding('CORE', 97.5, 90),
      holding('A', 0.5, 1),
      holding('B', 0.5, 1),
      holding('C', 0.5, 1),
    ]);
    expect(result.bad.find((item) => item.id === 'tiny-positions').text).toContain('noise, not impact');
  });

  it('flags idle cash at 20% and thin cash under 3%', () => {
    const idle = ruled([holding('A', 100, 100)], 25);
    expect(idle.bad.map((item) => item.id)).toContain('idle-cash');
    expect(idle.actions.map((item) => item.id)).toContain('deploy-cash-in-tranches');
    const thin = ruled([holding('A', 1000, 1000)], 10);
    expect(thin.bad.map((item) => item.id)).toContain('thin-cash');
  });

  it('mentions negative news only when the feed marks it, and never invents a tone', () => {
    const rows = [holding('INFY', 100, 90)];
    const silent = ruled(rows, null, { news: [{ symbol: 'INFY', title: 'Infosys wins a deal' }] });
    expect(silent.bad.map((item) => item.id)).not.toContain('negative-news');
    const flagged = ruled(rows, null, {
      news: [{ symbol: 'INFY', title: 'Infosys faces a penalty', negative: true }],
    });
    expect(flagged.bad.find((item) => item.id === 'negative-news').symbols).toEqual(['INFY']);
  });

  it('keeps action wording to consider and review', () => {
    const { holdings, cash } = balancedBook();
    const samples = [
      evaluateRules(measurePortfolio(holdings, cash), { watchlist: ['Insurance', 'Paints'] }),
      ruled([
        holding('A', 50, 100, { sector: 'Private banks' }),
        holding('B', 50, 40, { sector: 'Private banks' }),
      ], 500),
    ];
    for (const sample of samples) {
      for (const item of sample.actions) {
        expect(`${item.text} ${item.reason} ${item.researchPrompt}`.toLowerCase()).not.toMatch(/\b(buy|sell)\b/);
      }
    }
  });
});

describe('score and verdict', () => {
  it('scores cash on the band and at the edges', () => {
    expect(cashDeploymentScore(0)).toBe(0);
    expect(cashDeploymentScore(0.03)).toBeCloseTo(60);
    expect(cashDeploymentScore(0.05)).toBe(100);
    expect(cashDeploymentScore(0.15)).toBe(100);
    expect(cashDeploymentScore(0.2)).toBeCloseTo(75);
    expect(cashDeploymentScore(0.35)).toBe(0);
    expect(cashDeploymentScore(null)).toBeNull();
  });

  it('scores a balanced book at 97 and leads with the strongest good point', () => {
    const input = balancedBook();
    const view = portfolioInsights(input);
    expect(view.score.total).toBe(97);
    expect(view.score.scoreVersion).toBe(2);
    expect(view.score.pillars.map((pillar) => pillar.key)).toEqual([
      'diversification', 'concentration', 'quality',
    ]);
    expect(view.verdict).toMatchObject({
      headline: 'Healthy and balanced: 21 of 21 holdings are in profit (100%).',
      tone: 'good',
      chips: ['Low risk', 'Health 97'],
    });
    expect(view.good.map((item) => item.id)).toEqual([
      'profit-breadth', 'diversified', 'cash-buffer', 'no-giant', 'top-winners',
    ]);
    expect(view.bad).toEqual([]);
    expect(pickPersonality(measurePortfolio(input.holdings, input.cash), view.score).label).toBe('Balanced Builder');
  });

  it('scores a concentrated bank book as caution and names the sector', () => {
    const view = run({
      holdings: [
        holding('HDFCBANK', 4000, 2000, { sector: 'Private banks' }),
        holding('ICICIBANK', 1000, 800, { sector: 'Private banks' }),
        holding('SBIN', 1000, 900, { sector: 'Private banks' }),
        holding('AXISBANK', 1000, 700, { sector: 'Private banks' }),
        holding('KOTAKBANK', 1000, 600, { sector: 'Private banks' }),
      ],
      cash: 0,
    });
    expect(view.score.total).toBe(38);
    expect(view.verdict.tone).toBe('caution');
    expect(view.verdict.headline).toMatch(/^Health 38: 37 points from Good\./);
    expect(view.verdict.chips).toEqual(['High risk', 'Health 38']);
    expect(view.extras.personality.label).toBe('Concentrated Compounder');
  });

  it('drops the cash pillar when cash is unknown', () => {
    const view = run({ holdings: [holding('A', 100, 80), holding('B', 100, 90)], cash: null });
    expect(view.score.pillars.map((pillar) => pillar.key)).not.toContain('cash');
  });

  it('returns the same view for the same input', () => {
    const input = { ...balancedBook(), news: [], events: [] };
    expect(portfolioInsights(input)).toEqual(portfolioInsights(input));
  });
});

describe('fixtures', () => {
  it('reads an empty book without zero metrics', () => {
    const view = run({ holdings: [], cash: 500 });
    expect(view.verdict.headline).toBe('No holdings to read yet.');
    expect(view.good).toEqual([]);
    expect(view.bad).toEqual([]);
    expect(view.score).toBeNull();
    expect(presentStats(view.stats)).toEqual([]);
  });

  it('reads a one-stock book', () => {
    const view = run({ holdings: [holding('INFY', 100, 90)] });
    expect(view.bad.map((item) => item.id)).toContain('single-stock');
    expect(view.visuals.concentration.maxWeight).toBe(1);
    expect(view.visuals.sectorAlloc[0].name).toBe('Information technology');
  });

  it('labels a cash-heavy book, a scattered book, a recovery book, and a steady book', () => {
    const waiter = run({
      holdings: [holding('A', 80, 100), holding('B', 80, 100)],
      cash: 800,
    });
    expect(waiter.extras.personality.label).toBe('Cash-Heavy Waiter');

    const scattered = run({
      holdings: [
        holding('CORE', 70, 100),
        holding('A', 0.5, 1),
        holding('B', 0.5, 1),
        holding('C', 0.5, 1),
      ],
      cash: 0,
    });
    expect(scattered.extras.personality.label).toBe('Scattered Collector');

    const recovery = run({
      holdings: Array.from({ length: 12 }, (_, index) => holding(
        `R${index}`,
        index < 3 ? 70 : 110,
        100,
        { sector: index < 6 ? 'Metals' : 'Oil and gas' },
      )),
      cash: 1200 / 9,
    });
    expect(recovery.extras.personality.label).toBe('Recovery Project');

    const steady = run({
      holdings: Array.from({ length: 11 }, (_, index) => holding(
        `S${index}`,
        index < 5 ? 110 : index < 9 ? 90 : 70,
        100,
        { sector: sectors[index % 4] },
      )),
      cash: 1100 / 9,
    });
    expect(steady.extras.personality.label).toBe('Steady Investor');
  });

  it('summarises a mutual fund when that is the whole book', () => {
    const view = run({
      holdings: fundInsightRows([{ name: 'Axis Bluechip', current: 420, invested: 400, pnl: 20 }]),
    });
    expect(view.stats.totalValue).toBe(420);
    expect(view.stats.pnl).toBe(20);
    expect(view.rows[0].symbol).toBe('Axis Bluechip');
  });

  it('keeps a missing price out of the score and still reads the priced name', () => {
    const view = run({
      holdings: [
        { symbol: 'NOPRICE', quantity: 4 },
        holding('TCS', 100, 100),
      ],
    });
    expect(view.extras.unpriced).toBe(1);
    expect(view.rows.map((row) => row.symbol)).toEqual(['TCS']);
  });
});

describe('directory-backed sector coverage', () => {
  it('does not fill a missing listing match from cached or hardcoded ticker classifications', () => {
    const view = run({
      holdings: [
        holding('HDFCBANK', 100, 90, { sectorDirectoryOnly: true, sector: '' }),
        holding('TCS', 100, 90, { sectorDirectoryOnly: true, sector: '' }),
      ],
      reference: { sectors: { HDFCBANK: 'Private banks', TCS: 'Information technology' } },
      resolveSector: () => 'Guessed sector',
    });
    expect(view.visuals.sectorCoverage).toBe(0);
    expect(view.score.confidence.level).toBe('Low');
    expect(view.rows.every(row => !row.sector)).toBe(true);
    expect(buildSummaryViewModel(view).spread.mappedSectorWeights).toEqual({});
  });

  it('counts the directory-mapped market value, not the number of tickers', () => {
    const view = run({
      holdings: [
        holding('HDFCBANK', 300, 90, { sectorDirectoryOnly: true, sector: 'Private banks' }),
        holding('TCS', 100, 90, { sectorDirectoryOnly: true, sector: '' }),
      ],
    });
    expect(view.visuals.sectorCoverage).toBe(0.75);
    expect(buildSummaryViewModel(view).coveragePct).toBe(75);
    expect(view.rows.find(row => row.symbol === 'TCS').sector).toBe('');
  });

  it('does not classify a merged ticker when one of its directory matches is missing', () => {
    const view = run({
      holdings: [
        holding('HDFCBANK', 100, 90, { sectorDirectoryOnly: true, sector: 'Private banks' }),
        holding('HDFCBANK', 100, 90, { sectorDirectoryOnly: true, sector: '' }),
      ],
    });
    expect(view.visuals.sectorCoverage).toBe(0);
    expect(view.rows[0].sector).toBe('');
  });
});

describe('extras', () => {
  it('uses the last saved dividend per share when no yield is on file', () => {
    const view = portfolioInsights({
      holdings: [{ symbol: 'INFY', quantity: 10, lastPrice: 2000, averagePrice: 1000 }],
      reference: {
        dividends: { INFY: { quantity: 10, perShare: 18, yearly: 180 } },
      },
      watchlist: [],
    });
    expect(view.extras.dividendEstimate.yearly).toBe(180);
  });

  it('stresses only holdings with a beta and estimates dividends only where a yield is on file', () => {
    const book = measurePortfolio([
      { ...holding('A', 1000, 1000), beta: 1, dividendYield: 0.02 },
      holding('B', 1000, 1000),
    ], 0);
    expect(stressTest(book)).toMatchObject({ loss: 100, skipped: 1 });
    expect(stressTest(book).pct).toBeCloseTo(0.05);
    expect(dividendEstimate(book)).toMatchObject({ yearly: 20, skipped: 1 });
    expect(stressTest(measurePortfolio([holding('A', 100, 100)], null))).toBeNull();
    expect(dividendEstimate(measurePortfolio([holding('A', 100, 100)], null))).toMatchObject({
      yearly: 0,
      skipped: 1,
    });
  });

  it('shows news and the next week of events, and hides an empty news count from the lines', () => {
    const now = new Date('2026-12-05T12:00:00+05:30');
    const view = portfolioInsights({
      holdings: [holding('INFY', 100, 90)],
      news: [
        { symbol: 'INFY', title: 'Infosys faces a penalty', negative: true },
        { symbol: 'INFY', title: 'Infosys opens a campus' },
        { symbol: 'TCS', title: 'TCS is not held' },
      ],
      events: [
        { symbol: 'INFY', kind: 'results', date: '2026-12-08', label: 'Results' },
        { symbol: 'INFY', kind: 'ex-dividend', date: '2026-12-20', label: 'Ex-dividend' },
        { symbol: 'TCS', kind: 'results', date: '2026-12-06', label: 'Results' },
      ],
      watchlist: [],
      now,
    });
    expect(view.extras.newsCount).toBe(2);
    expect(view.extras.headlines).toHaveLength(2);
    expect(view.extras.events.map((event) => event.date)).toEqual(['2026-12-08']);
    expect(run({ holdings: [holding('INFY', 100, 90)] }).extras.newsCount).toBe(0);
  });

  it('maps share rows and does not put available cash on the visible stats or margin lines', () => {
    const shares = shareInsightRows([{
      symbol: 'INFY', quantity: 2, price: 1600, average: 1500, pnl: 200, dayChange: 10, dayChangePct: 0.5,
    }]);
    const view = run({ holdings: shares, cash: 800 });
    const labels = presentStats(view.stats).map((line) => line.label);
    expect(labels).not.toEqual(expect.arrayContaining(['Available cash', 'Cash']));
    expect(JSON.stringify(presentStats(view.stats)).toLowerCase()).not.toContain('available');
    const lines = visibleMargins([
      { book: 'equity', available: 800, used: 200, net: 1000 },
      { book: 'commodity', available: 50, used: 0, net: 0 },
    ]);
    expect(lines).toEqual([{ book: 'equity', label: 'Equity', used: 200, net: 1000 }]);
    expect(JSON.stringify(lines)).not.toContain('800');
  });

  it('keeps a T+1-only Kite row and sums rupee day P&L the way Kite web does', () => {
    const account = kiteAccount([{
      name: 'get_holdings',
      ok: true,
      data: [
        {
          tradingsymbol: 'OLECTRA', quantity: 0, t1_quantity: 271, average_price: 969.7,
          last_price: 969.35, close_price: 1029.4, day_change: -60.05, day_change_percentage: -5.8335,
        },
        {
          tradingsymbol: 'INFY', quantity: 2, average_price: 1500, last_price: 1600, close_price: 1590,
        },
      ],
    }]);
    const day = (969.35 - 1029.4) * 271 + (1600 - 1590) * 2;

    const view = run({ holdings: shareInsightRows(account.holdings) });
    expect(view.rows.map((row) => row.symbol)).toEqual(['OLECTRA', 'INFY']);
    expect(view.stats.totalValue).toBeCloseTo(271 * 969.35 + 3200, 6);
    expect(view.stats.invested).toBeCloseTo(271 * 969.7 + 3000, 6);
    expect(view.stats.dayChange).toBeCloseTo(day, 6);

    const facts = buildBookFacts({ rows: account.holdings });
    const olectra = facts.rows.find((row) => row.symbol === 'OLECTRA');
    expect(olectra).toMatchObject({ quantity: 271, averagePrice: 969.7 });
    expect(olectra.invested).toBeCloseTo(271 * 969.7, 6);
    expect(facts.dayRupees).toBeCloseTo(day, 6);
  });
});

describe('reference cache and last visit', () => {
  it('keeps a week-old cache stale until quotes are stored', async () => {
    const week = 7 * 24 * 60 * 60 * 1000;
    expect(referenceIsStale(1000, 1000 + week - 1)).toBe(false);
    expect(referenceIsStale(1000, 1000 + week)).toBe(true);
    const writes = [];
    const fresh = await loadPortfolioReference({
      now: 5000,
      read: async () => ({ savedAt: 5000, betas: { INFY: 0.8 }, sectors: {}, dividendYields: {}, events: [] }),
      write: async (value) => writes.push(value),
    });
    expect(writes).toEqual([]);
    expect(fresh.betas.INFY).toBe(0.8);
    const held = [];
    const stale = await loadPortfolioReference({
      now: 5000 + week + 1,
      read: async () => ({ savedAt: 5000, betas: { INFY: 0.9 }, dividendYields: { INFY: 0.02 }, sectors: {}, events: [] }),
      write: async (value) => held.push(value),
    });
    expect(held).toEqual([]);
    expect(stale.betas.INFY).toBe(0.9);
    expect(stale.dividendYields.INFY).toBe(0.02);
    expect(stale.savedAt).toBe(5000);
    expect(referenceIsStale(stale.savedAt, 5000 + week + 1)).toBe(true);
  });

  it('shows a delta only after a snapshot from a different sync exists', async () => {
    expect(visitDelta(null, 100)).toEqual({ kind: 'first' });
    const store = new Map();
    const read = async (key) => store.get(key) || null;
    const write = async (value) => store.set(value.key, value);
    expect(await rememberVisit('user-1', 1000, { now: 10, read, write })).toEqual({ kind: 'first' });
    expect(await rememberVisit('user-1', 1250, { now: 20, read, write })).toBeNull();
    const later = 10 + 13 * 60 * 60 * 1000;
    expect(await rememberVisit('user-1', 1250, { now: later, read, write })).toMatchObject({
      kind: 'delta',
      delta: 250,
      previousValue: 1000,
    });
  });

  it('treats a blocked Kite refresh as a session to reconnect', () => {
    expect(kiteSessionExpired('Connect again to download a new copy.', '')).toBe(true);
    expect(kiteSessionExpired('', 'Saved')).toBe(false);
  });

  it('marks a dead broker session on a saved refresh payload', () => {
    expect(shouldReconnectAfterRefresh({ needsReconnect: true })).toBe(true);
    expect(shouldReconnectAfterRefresh({ needsReconnect: false, notice: 'Connect again' })).toBe(false);
    expect(shouldReconnectAfterRefresh(null, 'KITE_UNAUTHORIZED')).toBe(true);
    expect(shouldReconnectAfterRefresh(null, 'TICKERTAPE_UNAUTHORIZED')).toBe(true);
    expect(shouldReconnectAfterRefresh(null, 'KITE_BLOCKED')).toBe(false);
  });

  it('starts a new sign-in from Refresh and does not replay the download', () => {
    for (const file of [
      '../../../composables/useKiteMcp.js',
      '../../../composables/useTickertapeMcp.js',
    ]) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      const refresh = source.slice(
        source.indexOf('async function refresh'),
        source.indexOf('async function disconnect'),
      );
      expect(refresh).toContain('await connect()');
      expect(refresh).not.toContain('refreshKiteData');
      expect(refresh).not.toContain('refreshTickertapeData');
      expect(refresh).not.toContain('/refresh');
    }
  });
});

describe('summary screen', () => {
  it('does not render an Available cash figure', () => {
    const files = [
      '../../../components/portfolio/PortfolioSummary.vue',
      '../../../components/portfolio/KeyStats.vue',
      '../../../components/portfolio/CashMarginsRow.vue',
      '../../../pages/tickertape/TickertapeOverview.vue',
    ];
    for (const file of files) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(source.toLowerCase()).not.toContain('available cash');
    }
  });
});
