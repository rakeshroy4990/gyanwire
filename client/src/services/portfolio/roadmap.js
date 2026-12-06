import { diagnoseConcentration } from './leverage.js';
import { measurePortfolio } from './metrics.js';
import { describeMove, findMove, previewMove, scoreContext } from './moves.js';
import { scorePortfolio } from './score.js';
import { THRESHOLDS as T } from './thresholds.js';

function totalOf(ctx, news) {
  return scorePortfolio(ctx, { news })?.total ?? null;
}

function rankOf(delta, effort, moveId, ctx) {
  const base = delta / (T.EFFORT_WEIGHT[effort] || 1);
  if (!T.QUALITY_AWARE_LEVER) return base;
  const diagnosis = diagnoseConcentration(ctx, { news: ctx.news || [] });
  if (diagnosis.cause === 'thin-book') {
    if (moveId === 'diversify-thin-book') return base + 1000;
    if (moveId === 'trim-oversized') return -1;
  }
  if (moveId === 'trim-oversized' && diagnosis.cause === 'strong-overgrown' && !diagnosis.hard.length) {
    return -1;
  }
  if (moveId === 'trim-oversized' && diagnosis.weak.length === 0 && diagnosis.hard.length === 0) {
    return -1;
  }
  return base;
}

/**
 * Greedy ladder. Each step's points are a fresh score() on the what-if book.
 * Market moves are a watch. Data moves do not change the score.
 */
export function buildRoadmap(measured, { news = [], watchlist = [] } = {}) {
  const assumptions = [
    'A trim moves value into a pool. A new position is funded from that pool.',
    'If the pool is empty, a new position needs fresh money and is left out of the reachable score.',
    'Each point is the health score on that what-if book.',
    'A deep loss is a review and a watch. The score does not ask you to exit it.',
    'A thin book of strong names is fixed by adding or directing new money, not by selling the winners.',
  ];
  if (!measured?.holdings) {
    return {
      current: null,
      ceiling: null,
      ceilingNote: '',
      steps: [],
      rungs: [],
      watch: [],
      dataSteps: [],
      assumptions,
    };
  }

  const newsList = news || [];
  let ctx = scoreContext(measured, { news: newsList, watchlist });
  const current = totalOf(ctx, newsList);
  const steps = [];
  const used = new Set();

  while (steps.length < 12) {
    const scoreNow = totalOf(ctx, newsList);
    if (scoreNow == null || scoreNow >= T.MILESTONE_MAX) break;
    let best = null;
    for (const move of [
      'diversify-thin-book',
      'trim-oversized',
      'trim-top-sector',
      'trim-top5',
      'consolidate-tiny',
      'add-sectors',
    ].map(findMove)) {
      if (!move || used.has(move.id) || move.control !== 'you' || !move.applies(ctx)) continue;
      const preview = previewMove(ctx, move.id, { news: newsList, watchlist: ctx.watchlist });
      if (!preview?.applies || preview.needsFreshMoney || preview.after?.needsFreshMoney) continue;
      const afterScore = totalOf(preview.after, newsList);
      const delta = afterScore - scoreNow;
      if (delta < T.MIN_STEP_DELTA) continue;
      const rank = rankOf(delta, move.effort, move.id, ctx);
      if (rank < 0) continue;
      const described = describeMove(move, ctx);
      if (!best || rank > best.rank || (rank === best.rank && described.id < best.id)) {
        best = { described, after: preview.after, delta, afterScore, rank };
      }
    }
    if (!best) break;
    used.add(best.described.id);
    ctx = best.after;
    steps.push({
      ...best.described,
      deltaPoints: best.delta,
      cumulativeScore: best.afterScore,
    });
  }

  const ceiling = steps.length ? steps[steps.length - 1].cumulativeScore : current;
  const watch = marketSteps(measured, newsList, watchlist);
  const dataSteps = dataMoves(measured, newsList, watchlist);

  return {
    current,
    ceiling,
    ceilingNote: ceilingNote(ceiling, watch),
    steps,
    rungs: assignRungs(current, ceiling, steps),
    watch,
    dataSteps,
    assumptions,
  };
}

function marketSteps(measured, news, watchlist) {
  const move = findMove('recover-losers');
  const before = scoreContext(measured, { news, watchlist });
  if (!move.applies(before)) return [];
  const preview = previewMove(measured, move.id, { news, watchlist });
  const beforeScore = totalOf(before, news);
  const afterScore = totalOf(preview.after, news);
  const delta = afterScore - beforeScore;
  return [{
    ...describeMove(move, before),
    deltaPoints: delta,
    cumulativeScore: afterScore,
  }];
}

function dataMoves(measured, news, watchlist) {
  const before = scoreContext(measured, { news, watchlist });
  return ['complete-sector-map', 'tag-asset-classes'].flatMap((id) => {
    const move = findMove(id);
    if (!move.applies(before)) return [];
    const described = describeMove(move, before);
    return [{ ...described, deltaPoints: 0, cumulativeScore: totalOf(before, news) }];
  });
}

function ceilingNote(ceiling, watch) {
  const reach = `Reachable today: ${ceiling}.`;
  if (ceiling >= T.MILESTONE_MAX) return reach;
  const losers = watch.find((step) => step.id === 'recover-losers' && step.deltaPoints >= T.MIN_STEP_DELTA);
  if (losers) {
    const count = losers.symbols.length;
    return `${reach} The rest needs ${count} deep ${count === 1 ? 'loser' : 'losers'} to recover.`;
  }
  return `${reach} The rest needs fresh money or a price change, which this ladder leaves out.`;
}

function assignRungs(current, ceiling, steps) {
  const first = Math.floor(current / T.MILESTONE_STEP) * T.MILESTONE_STEP + T.MILESTONE_STEP;
  const rungs = [];
  for (let target = first; target <= T.MILESTONE_MAX; target += T.MILESTONE_STEP) {
    rungs.push({ target, reachable: target <= ceiling, steps: [] });
  }
  let prev = current;
  const placed = new Set();
  for (const step of steps) {
    const rung = rungs.find((item) => prev < item.target && step.cumulativeScore >= item.target && item.steps.length < T.STEPS_PER_RUNG_MAX);
    if (rung && !placed.has(step.id)) {
      rung.steps.push(step);
      placed.add(step.id);
    }
    prev = step.cumulativeScore;
  }
  return rungs;
}

/** Local what-if. Applies the ticked steps in ladder order and returns the real score. */
export function simulateSelection(book, stepIds, { news = [], watchlist = [] } = {}) {
  const selected = new Set(stepIds || []);
  const measured = book?.sectorWeights ? book : measurePortfolio(book?.rows || [], book?.cash ?? null);
  let ctx = scoreContext(measured, { news, watchlist });
  for (const id of (stepIds || [])) {
    const move = findMove(id);
    if (!move || !selected.has(id) || move.control !== 'you' || !move.applies(ctx)) continue;
    const next = move.transform(ctx);
    if (next.needsFreshMoney) continue;
    ctx = next;
  }
  return scorePortfolio(ctx, { news });
}
