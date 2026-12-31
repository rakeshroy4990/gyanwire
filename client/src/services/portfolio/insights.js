import { knownSector, listedSectorNames } from '../../utils/mcpView.js';
import { buildActionCards } from './cards.js';
import { concentrationGauges } from './gauges.js';
import { breakEvenGain, measurePortfolio, rankedMovers } from './metrics.js';
import { previewMove } from './moves.js';
import { personalityGap, pickPersonality } from './personality.js';
import { buildRoadmap } from './roadmap.js';
import { evaluateRules } from './rules.js';
import { scorePortfolio } from './score.js';
import { dividendEstimate, stressTest } from './stress.js';
import { buildVerdict } from './verdict.js';

function lookup(map, symbol) {
  if (!map) return undefined;
  return map[symbol] ?? map[String(symbol || '').toUpperCase()];
}

function withReference(holdings, reference, resolveSector) {
  return (holdings || []).map((row) => {
    const symbol = String(row?.symbol || row?.tradingsymbol || '').trim();
    const sector = String(
      row?.sectorDirectoryOnly ? (row.sector || '') : (row?.sector || lookup(reference?.sectors, symbol) || resolveSector(symbol) || ''),
    ).trim();
    const name = String(row?.name || lookup(reference?.names, symbol) || '').trim();
    const beta = row?.beta != null && row.beta !== '' ? row.beta : lookup(reference?.betas, symbol);
    const dividendYield = row?.dividendYield != null && row.dividendYield !== ''
      ? row.dividendYield
      : lookup(reference?.dividendYields, symbol);
    const savedRate = lookup(reference?.dividends, symbol)?.perShare;
    const dividendPerShare = row?.dividendPerShare != null && row.dividendPerShare !== ''
      ? row.dividendPerShare
      : (lookup(reference?.dividendPerShare, symbol) ?? (Number(savedRate) > 0 ? savedRate : undefined));
    return {
      ...row,
      symbol,
      name,
      sector,
      beta: beta == null || beta === '' ? undefined : beta,
      dividendYield: dividendYield == null || dividendYield === '' ? undefined : dividendYield,
      dividendPerShare: dividendPerShare == null || dividendPerShare === '' ? undefined : dividendPerShare,
    };
  });
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function newsTouching(rows, news) {
  const symbols = rows.map((row) => row.symbol.toUpperCase()).filter((symbol) => symbol.length >= 2);
  const hits = [];
  for (const item of news || []) {
    const title = String(item?.title || item?.headline || '').trim();
    if (!title) continue;
    const symbol = String(item?.symbol || '').toUpperCase();
    const named = symbol && symbols.includes(symbol);
    const mentioned = symbols.some((name) => new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i').test(title));
    if (!named && !mentioned) continue;
    hits.push({
      symbol: item.symbol || '',
      title,
      negative: Boolean(item.negative),
    });
  }
  return hits;
}

function dayStart(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function upcomingEvents(rows, events, now) {
  const held = new Set(rows.map((row) => row.symbol.toUpperCase()));
  const start = dayStart(now);
  if (start == null) return [];
  const limit = start + 7 * 24 * 60 * 60 * 1000;
  return (events || []).flatMap((event) => {
    const symbol = String(event?.symbol || '').toUpperCase();
    const when = dayStart(event?.date);
    if (!symbol || !held.has(symbol) || when == null || when < start || when > limit) return [];
    return [{
      symbol: event.symbol,
      kind: event.kind || '',
      date: event.date,
      label: event.label || (event.kind === 'ex-dividend' ? 'Ex-dividend' : 'Results'),
    }];
  });
}

function sliceOf(row) {
  return {
    symbol: row.symbol,
    returnPct: row.returnPct,
    pnl: row.pnl,
    weight: row.weight,
    assetClass: row.assetClass || 'equity',
    breakEven: row.returnPct != null && row.returnPct < 0 ? breakEvenGain(row.returnPct) : null,
  };
}

function visualsOf(measured) {
  const weights = measured.assetWeights || {};
  const movers = rankedMovers(measured.rows || []);
  const sectorAlloc = (measured.sectorWeights || []).map((sector) => ({
    name: sector.name,
    weight: sector.weight,
    symbols: sector.symbols,
  }));
  if (weights.sgb > 0.005) sectorAlloc.push({ name: 'Gold bonds', weight: weights.sgb, symbols: [] });
  if (weights.mf > 0.005) sectorAlloc.push({ name: 'Mutual funds', weight: weights.mf, symbols: [] });
  if (weights.etfUnmapped > 0.005) sectorAlloc.push({ name: 'ETFs', weight: weights.etfUnmapped, symbols: [] });
  return {
    sectorAlloc,
    unclassified: weights.equityUnmapped || 0,
    sectorCoverage: measured.sectorCoverage ?? null,
    topGainers: movers.gainers.map(sliceOf),
    topLosers: movers.losers.map(sliceOf),
    concentration: measured.holdings ? {
      largestSymbol: measured.largestSymbol,
      maxWeight: measured.maxWeight,
      top5: measured.top5,
      effectiveN: measured.effectiveN,
    } : null,
  };
}

const EMPTY_ROADMAP = {
  current: null,
  ceiling: null,
  ceilingNote: '',
  steps: [],
  rungs: [],
  watch: [],
  dataSteps: [],
  assumptions: [],
};

function pointDeltas(measured, news, watchlist) {
  const before = scorePortfolio(measured, { news })?.total;
  const map = {};
  for (const id of [
    'diversify-thin-book',
    'trim-oversized',
    'trim-top-sector',
    'trim-top5',
    'consolidate-tiny',
    'add-sectors',
    'recover-losers',
  ]) {
    const preview = previewMove(measured, id, { news, watchlist });
    if (!preview?.applies || preview.needsFreshMoney || before == null) {
      map[id] = 0;
      continue;
    }
    const after = scorePortfolio(preview.after, { news })?.total;
    map[id] = after == null ? 0 : Math.max(0, after - before);
  }
  return map;
}

function emptyView(unpriced) {
  const measured = { holdings: 0, rows: [], sectorWeights: [] };
  return {
    verdict: buildVerdict({ measured }),
    score: null,
    stats: {
      totalValue: null,
      invested: null,
      pnl: null,
      pnlPct: null,
      dayChange: null,
      dayChangePct: null,
      cash: null,
      cashPct: null,
      cashDragMonthly: null,
      holdings: 0,
      sectors: 0,
      xirr: null,
    },
    good: [],
    bad: [],
    actions: [],
    roadmap: EMPTY_ROADMAP,
    cards: [],
    gauges: [],
    visuals: visualsOf(measured),
    extras: {
      personality: null,
      stress: null,
      dividendEstimate: null,
      newsCount: 0,
      headlines: [],
      events: [],
      unpriced,
    },
    rows: [],
  };
}

/**
 * One deterministic view model for the summary.
 * The same input always returns the same verdict, score, and lists.
 */
export function portfolioInsights({
  holdings = [],
  cash = null,
  news = [],
  events = [],
  reference = {},
  watchlist = listedSectorNames(),
  now = new Date(),
  resolveSector = knownSector,
  marginUsed = 0,
  snoozed = [],
} = {}) {
  const measured = measurePortfolio(
    withReference(holdings, reference, resolveSector),
    cash,
    { now },
  );
  if (!measured.holdings) return emptyView(measured.unpriced);

  const rules = evaluateRules(measured, { news, watchlist, marginUsed });
  const score = scorePortfolio(measured, { news });
  const deltas = pointDeltas(measured, news, watchlist);
  const roadmap = {
    ...buildRoadmap(measured, { news, watchlist }),
    scoreDelta: deltas,
  };
  const withPoints = (item) => {
    let points = item.pointsAtStake ?? 0;
    if (item.fixActionId === 'review-losers') points = deltas['recover-losers'] ?? 0;
    else if (item.fixActionId === 'diversify-or-trim') {
      points = Math.max(deltas['diversify-thin-book'] || 0, deltas['trim-oversized'] || 0);
    } else if (item.fixActionId) points = deltas[item.fixActionId] ?? 0;
    return { ...item, pointsAtStake: points };
  };
  const good = rules.good.map(withPoints);
  const bad = rules.bad.map(withPoints);
  const stories = newsTouching(measured.rows, news);
  const dividend = dividendEstimate(measured);
  const personality = pickPersonality(measured, score);
  return {
    verdict: buildVerdict({ good, bad, score, measured, roadmap }),
    score,
    stats: {
      totalValue: measured.totalValue,
      invested: measured.invested,
      pnl: measured.pnl,
      pnlPct: measured.pnlPct,
      dayChange: measured.dayChange,
      dayChangePct: measured.dayChangePct,
      cash: measured.cash,
      cashPct: measured.cashPct,
      cashDragMonthly: measured.cashDragMonthly,
      holdings: measured.holdings,
      sectors: measured.sectors,
      xirr: measured.xirr,
    },
    good,
    bad,
    actions: rules.actions,
    roadmap,
    cards: buildActionCards({ measured, roadmap, score, snoozed }),
    gauges: concentrationGauges(measured, deltas),
    visuals: visualsOf(measured),
    extras: {
      personality,
      personalityGap: personalityGap(measured, score, roadmap),
      stress: stressTest(measured),
      dividendEstimate: dividend,
      newsCount: stories.length,
      headlines: stories.slice(0, 2),
      events: upcomingEvents(measured.rows, events, now),
      unpriced: measured.unpriced,
    },
    simulation: { rows: measured.rows, cash: measured.cash, news, watchlist },
    rows: measured.rows.map((row) => ({
      symbol: row.symbol,
      name: row.name || '',
      weight: row.weight,
      returnPct: row.returnPct,
      value: row.value,
      pnl: row.pnl,
      sector: row.sector,
      ...(row.sectorDirectoryOnly ? { sectorDirectoryOnly: true } : {}),
    })),
  };
}
