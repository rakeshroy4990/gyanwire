import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assetClassOf } from '../assets.js';
import { buildActionCards, isReviewSnoozed } from '../cards.js';
import { portfolioInsights } from '../insights.js';
import { breakEvenGain, measurePortfolio, rankedMovers } from '../metrics.js';
import { findMove, MOVES, previewMove } from '../moves.js';
import { buildRoadmap } from '../roadmap.js';
import { evaluateRules } from '../rules.js';
import { scorePortfolio } from '../score.js';
import { visitDelta } from '../snapshot.js';
import { presentStats } from '../present.js';
import { THRESHOLDS as T } from '../thresholds.js';

function holding(symbol, last, average, extra = {}) {
  return { symbol, quantity: 1, lastPrice: last, averagePrice: average, ...extra };
}

function book(rows, extra = {}) {
  return measurePortfolio(rows, extra.cash ?? null);
}

describe('asset classes and coverage', () => {
  it('tags gold bonds, funds, and stocks', () => {
    expect(assetClassOf({ symbol: 'SGBMAR32' })).toBe('sgb');
    expect(assetClassOf({ symbol: 'INFY', assetClass: 'etf' })).toBe('etf');
    expect(assetClassOf({ symbol: 'AXISBLUE', assetClass: 'mf' })).toBe('mf');
    expect(assetClassOf({ symbol: 'INFY' })).toBe('equity');
  });

  it('keeps gold and funds out of the sector gap and reports coverage', () => {
    const measured = book([
      holding('INFY', 20, 20, { sector: 'Information technology' }),
      holding('TCS', 8, 8),
      holding('SGBMAR32', 30, 30),
      holding('AXIS', 42, 40, { assetClass: 'mf' }),
    ]);
    expect(measured.sectorCoverage).toBeCloseTo(20 / 28, 5);
    expect(measured.assetWeights.sgb).toBeCloseTo(30 / 100, 5);
    expect(measured.assetWeights.mf).toBeCloseTo(42 / 100, 5);
    expect(measured.sectorWeights.map((sector) => sector.name)).toEqual(['Information technology']);
    const view = portfolioInsights({
      holdings: [
        holding('INFY', 20, 20, { sector: 'Information technology' }),
        holding('TCS', 8, 8),
        holding('SGBMAR32', 30, 30),
        holding('AXIS', 42, 40, { assetClass: 'mf' }),
      ],
      watchlist: [],
      resolveSector: () => '',
    });
    expect(view.visuals.sectorAlloc.map((slice) => slice.name)).toEqual(
      expect.arrayContaining(['Gold bonds', 'Mutual funds']),
    );
    expect(view.visuals.unclassified).toBeCloseTo(8 / 100, 5);
  });
});

describe('score version 2', () => {
  it('leaves out the sector score and marks confidence low when coverage is thin', () => {
    const measured = book([
      holding('MAPPED', 28, 28, { sector: 'Metals' }),
      holding('KPITTECH', 72, 72),
    ]);
    expect(measured.sectorCoverage).toBeCloseTo(0.28, 5);
    const score = scorePortfolio(measured, { news: [] });
    expect(score.scoreVersion).toBe(2);
    expect(score.pillars.map((pillar) => pillar.key)).not.toContain('cash');
    expect(score.confidence.level).toBe('Low');
    expect(score.confidence.reason).toMatch(/28%/);
    expect(score.pillars.find((pillar) => pillar.key === 'diversification').note).toMatch(/left out/);
    const roadmap = buildRoadmap(measured, { news: [], watchlist: ['Information technology'] });
    expect(roadmap.dataSteps[0].id).toBe('complete-sector-map');
    expect(roadmap.steps.map((step) => step.id)).not.toContain('add-sectors');
    const view = portfolioInsights({
      holdings: [
        holding('MAPPED', 28, 28, { sector: 'Metals' }),
        holding('KPITTECH', 72, 72),
      ],
      watchlist: ['Information technology'],
      resolveSector: () => '',
    });
    const rendered = JSON.stringify(view.actions) + JSON.stringify(view.cards) + JSON.stringify(view.bad);
    expect(rendered).not.toMatch(/Information technology[^\n]{0,80}not in this book/i);
  });

  it('maps every needs-attention insight to one pillar or an explicit reason', () => {
    const samples = [
      book([holding('HEAVY', 300, 100), ...Array.from({ length: 8 }, (_, index) => holding(`S${index}`, 80, 80))]),
      book(Array.from({ length: 4 }, (_, index) => holding(`L${index}`, 50, 100, { sector: 'Cement' })), 0),
      book([holding('A', 100, 100)], 0),
    ];
    for (const measured of samples) {
      const result = evaluateRules(measured, { news: [{ symbol: 'A', negative: true }], marginUsed: 10 });
      for (const item of [...result.good, ...result.bad]) {
        expect(item.status).toMatch(/good|attention/);
        expect(item.fixActionId || item.noFixReason).toBeTruthy();
        expect(item.metric || /\d/.test(item.text)).toBeTruthy();
      }
    }
  });
});

describe('roadmap', () => {
  function concentrated() {
    return book([
      holding('HEAVY', 400, 200, { sector: 'Private banks' }),
      ...Array.from({ length: 8 }, (_, index) => holding(`S${index}`, 50, 40, { sector: index < 4 ? 'Metals' : 'Oil and gas' })),
    ]);
  }

  it('is deterministic and every step is a real score delta', () => {
    const measured = concentrated();
    const first = buildRoadmap(measured, { watchlist: ['Insurance'] });
    const second = buildRoadmap(measured, { watchlist: ['Insurance'] });
    expect(first).toEqual(second);
    expect(first.ceiling).toBeLessThanOrEqual(100);
    let ctx = measured;
    for (const step of first.steps) {
      expect(step.deltaPoints).toBeGreaterThanOrEqual(T.MIN_STEP_DELTA);
      const preview = previewMove(ctx, step.id, { watchlist: ['Insurance'] });
      expect(scorePortfolio(preview.after, { news: [] }).total).toBe(step.cumulativeScore);
      ctx = preview.after;
    }
    if (first.steps.length) expect(first.steps.at(-1).cumulativeScore).toBe(first.ceiling);
    const seen = new Set();
    for (const rung of first.rungs) {
      for (const step of rung.steps) {
        expect(seen.has(step.id)).toBe(false);
        seen.add(step.id);
      }
    }
  });

  it('never removes a deep loser', () => {
    const measured = book([
      holding('DEEP', 40, 100, { sector: 'Cement' }),
      holding('TINY', 1, 2),
      holding('CORE', 200, 180, { sector: 'Metals' }),
    ]);
    const losers = measured.deepLosers.map((row) => row.symbol);
    expect(losers).toContain('DEEP');
    for (const move of MOVES) {
      if (!move.applies(measured)) continue;
      const next = move.transform({ ...measured, rows: measured.rows.map((row) => ({ ...row })), pool: 1000, news: [], watchlist: [] });
      for (const symbol of losers) {
        expect(next.rows.map((row) => row.symbol)).toContain(symbol);
      }
    }
    expect(findMove('recover-losers')).toBeTruthy();
    expect(MOVES.some((move) => /sell/i.test(move.id))).toBe(false);
  });

  it('returns no ladder for an empty book', () => {
    const roadmap = buildRoadmap(measurePortfolio([], 500), {});
    expect(roadmap.steps).toEqual([]);
    expect(roadmap.rungs).toEqual([]);
    expect(roadmap.current).toBeNull();
  });
});

describe('actionable lines', () => {
  it('computes the gain needed to get back to the average price', () => {
    expect(breakEvenGain(-0.5)).toBeCloseTo(1, 5);
    expect(breakEvenGain(-0.5591)).toBeCloseTo(1.268, 2);
  });

  it('uses the same rupee order in the headline winners and the panel', () => {
    const view = portfolioInsights({
      holdings: [
        holding('SMALL', 110, 100),
        holding('BIG', 200, 100),
      ],
      watchlist: [],
    });
    const ordered = rankedMovers(view.rows.concat([]));
    expect(view.visuals.topGainers.map((row) => row.symbol)).toEqual(['BIG', 'SMALL']);
    expect(view.good.find((item) => item.id === 'top-winners').symbols[0]).toBe(ordered.gainers[0] ? 'BIG' : 'BIG');
    expect(view.good.find((item) => item.id === 'top-winners').symbols[0]).toBe('BIG');
  });

  it('hides a reviewed card without changing the score', () => {
    const holdings = [
      holding('HEAVY', 400, 200, { sector: 'Private banks' }),
      ...Array.from({ length: 8 }, (_, index) => holding(`S${index}`, 50, 40, { sector: 'Metals' })),
    ];
    const open = portfolioInsights({ holdings, watchlist: ['Insurance'] });
    const stepId = open.cards.find((card) => card.control === 'you')?.id;
    expect(stepId).toBeTruthy();
    const hidden = portfolioInsights({ holdings, watchlist: ['Insurance'], snoozed: [stepId] });
    expect(hidden.cards.map((card) => card.id)).not.toContain(stepId);
    expect(hidden.score.total).toBe(open.score.total);
    expect(hidden.roadmap.steps.map((step) => step.id)).toContain(stepId);
    const now = Date.now();
    expect(isReviewSnoozed(now - 1000, now)).toBe(true);
    expect(isReviewSnoozed(now - (T.REVIEW_SNOOZE_DAYS + 1) * 24 * 60 * 60 * 1000, now)).toBe(false);
    for (const card of open.cards) {
      expect(card.how.length).toBeGreaterThanOrEqual(3);
      expect(card.evidence.length).toBeGreaterThan(0);
    }
  });

  it('does not call a same-session change unchanged, and hides a flat today percent', () => {
    expect(visitDelta({ totalValue: 1000, savedAt: 0, scoreVersion: 1, score: 10 }, { totalValue: 1000, scoreVersion: 2, score: 40 }, 20)).toBeNull();
    const dayLater = 13 * 60 * 60 * 1000;
    expect(visitDelta(
      { totalValue: 1000, savedAt: 0, scoreVersion: 1, score: 60, symbols: ['A'] },
      { totalValue: 1000, scoreVersion: 2, score: 70, symbols: ['A'] },
      dayLater,
    )).toMatchObject({ scoringUpdated: true, scoreDelta: null });
    const stats = presentStats({
      totalValue: 100, invested: 90, pnl: 10, pnlPct: 0.1, dayChange: 0, dayChangePct: 0.00001, holdings: 1, sectors: 1, xirr: null,
    });
    expect(stats.map((line) => line.label)).not.toContain('Today %');
  });

  it('does not render available cash or an unchanged line', () => {
    const files = [
      '../../../components/portfolio/PortfolioSummary.vue',
      '../../../components/portfolio/ScoreRoadmap.vue',
      '../../../components/portfolio/ActionCard.vue',
      '../../../components/portfolio/InsightCards.vue',
      '../../../components/portfolio/KeyStats.vue',
    ];
    for (const file of files) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8').toLowerCase();
      expect(source).not.toContain('available cash');
      expect(source).not.toContain('unchanged');
    }
    const measured = book([holding('A', 100, 80)]);
    const cards = buildActionCards({
      measured,
      roadmap: buildRoadmap(measured, { watchlist: [] }),
      score: scorePortfolio(measured, { news: [] }),
    });
    expect(JSON.stringify(cards).toLowerCase()).not.toMatch(/\bsell\b/);
  });
});
