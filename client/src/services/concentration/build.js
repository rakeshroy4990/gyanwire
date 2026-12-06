import { benchmarkById } from './benchmark.js';
import { rankCandidates, fundingNote } from './candidates.js';
import { clustersFromCorrelation } from './clusters.js';
import { factorExposures, styleScores, themeWeights } from './exposures.js';
import { gapTable } from './gaps.js';
import { groupExposure } from './groups.js';
import { nameStats } from './names.js';
import { planRebalance } from './rebalance.js';
import { correlationFromCovariance, effectiveBets, ledoitWolf, riskShares } from './risk.js';
import { scoreBook } from './score.js';
import { amountOf, classifySymbol } from './sectorMap.js';
import { buildSectors } from './sectors.js';
import { trendDelta } from './snapshot.js';
import { stressBook } from './stress.js';
import { COVERAGE_MIN, HEAVYWEIGHT_CAP, NAME_CAP, TAX } from './thresholds.js';
import { headline, sectorVerdict } from './verdict.js';

export function buildConcentration(input = {}) {
  const settings = {
    benchmark: 'nifty500',
    riskProfile: 'balanced',
    regime: 'normal',
    nameCap: NAME_CAP,
    heavyweightCap: HEAVYWEIGHT_CAP,
    intent: {},
    tilts: {},
    alerts: false,
    ...input.settings,
  };
  const benchmark = benchmarkById(settings.benchmark);
  const measured = measure(input.holdings, {
    ...input,
    settings,
    benchmark,
  });
  if (!measured.rows.length) {
    return emptyView(benchmark, settings);
  }
  const scored = scoreBook(measured, { ...settings, constituents: benchmark.constituents });
  const gaps = gapTable(measured.sectors);
  const candidates = rankCandidates(gaps, measured.sectors, {
    signals: input.signals,
    regime: settings.regime,
  }).map((candidate) => ({
    ...candidate,
    fundingNote: fundingNote(candidate, {
      cash: Number(input.cash) || 0,
      portfolioValue: measured.portfolioValue,
      overSectors: measured.sectors.filter((sector) => sector.status === 'OVER').map((sector) => sector.name),
    }),
  }));
  const stress = stressBook({
    rows: measured.rows,
    sectors: measured.sectors,
    factors: measured.factors,
    themes: measured.themes,
    clusters: measured.clusters,
    portfolioValue: measured.portfolioValue,
  });
  const plan = planRebalance({
    rows: measured.rows,
    sectors: measured.sectors,
    portfolioValue: measured.portfolioValue,
    settings,
    now: input.now || new Date(),
  });
  const after = measure(applyTrades(measured.rows, plan.trades), {
    ...input,
    settings,
    benchmark,
    reuseClusters: measured,
  });
  const afterScore = after.rows.length
    ? scoreBook(after, { ...settings, constituents: benchmark.constituents })
    : scored;
  const notAssessed = unique([
    ...measured.notAssessed,
    ...stress.missing,
    plan.taxEstimate == null && plan.trades.some((trade) => trade.side === 'sell')
      ? 'Tax on sells that have no lot cost'
      : '',
  ]);
  const sectors = measured.sectors.map((sector) => ({
    ...publicSector(sector),
    verdict: sectorVerdict(sector, {
      deliberate: Boolean(settings.intent?.[sector.id]),
      portfolioValue: measured.portfolioValue,
      evidence: Boolean(input.evidence?.[sector.id]),
    }),
  }));
  const view = {
    score: scored,
    headline: headline({
      count: measured.rows.length,
      names: measured.names,
      coverage: measured.coverage.pct,
      grade: scored.grade,
      topSector: sectors.find((sector) => sector.weight > 0)?.name || '',
    }),
    trueBets: measured.clusterStats
      ? {
        effective: measured.clusterStats.effectiveBets,
        holdings: measured.rows.length,
        basis: 'risk',
        participation: measured.clusterStats.participation,
      }
      : {
        effective: measured.names.effectiveNames,
        holdings: measured.rows.length,
        basis: 'names',
      },
    coverage: measured.coverage,
    lenses: lenses(measured, scored),
    sectors,
    clusters: measured.clusters,
    exposures: {
      factors: measured.factors,
      style: measured.style,
      themes: measured.themes,
      groups: measured.groups.groups,
      capBuckets: measured.groups.capBuckets,
    },
    gaps,
    candidates,
    stress: stress.results,
    rebalance: {
      ...plan,
      before: snapshotSide(measured, scored),
      after: snapshotSide(after, afterScore),
    },
    notAssessed,
    watches: watches(measured),
    alerts: Boolean(settings.alerts),
    trend: trendDelta(input.history, { score: scored, trueBets: { effective: measured.names.effectiveNames, holdings: measured.rows.length }, coverage: measured.coverage, sectors }, input.now || new Date()),
    log: {
      benchmark: benchmark.label,
      asOf: benchmark.asOf,
      source: benchmark.source,
      riskProfile: settings.riskProfile,
      regime: settings.regime,
      coverageMin: COVERAGE_MIN,
      tax: TAX,
      generatedAt: (input.now || new Date()).toISOString(),
    },
    cash: Number(input.cash) || 0,
    portfolioValue: measured.portfolioValue,
  };
  view.trend = trendDelta(input.history, view, input.now || new Date());
  return view;
}

function emptyView(benchmark, settings) {
  return {
    score: { total: null, grade: null, graded: false, pillars: [] },
    headline: 'No holding has come back yet.',
    trueBets: { effective: 0, holdings: 0, basis: 'names' },
    coverage: { mapped: 0, total: 0, pct: 0 },
    lenses: {
      names: { score: null, line: 'No priced holding.', top1: 0, top5: 0, top10: 0, effectiveNames: 0, namesForHalf: 0, flags: [] },
      sectors: { score: null, line: 'No sector split yet.', activeShare: 0, effectiveSectors: 0, top3: [] },
      clusters: { score: null, line: 'Not assessed. Price history is not on file.', assessed: false },
      macroStyle: { score: null, line: 'Not assessed. Factor series and style inputs are not on file.', assessed: false },
      groups: { score: null, line: 'No group exposure yet.', flags: [] },
    },
    sectors: [],
    clusters: [],
    exposures: { factors: null, style: null, themes: [], groups: [], capBuckets: [] },
    gaps: [],
    candidates: [],
    stress: [],
    rebalance: { targets: [], trades: [], costEstimate: 0, taxEstimate: 0, turnoverPct: 0, before: null, after: null },
    notAssessed: ['No holdings'],
    watches: [],
    alerts: Boolean(settings.alerts),
    trend: { current: null, previous: null, changes: [] },
    log: {
      benchmark: benchmark.label,
      asOf: benchmark.asOf,
      source: benchmark.source,
      riskProfile: settings.riskProfile,
      regime: settings.regime,
      coverageMin: COVERAGE_MIN,
      tax: TAX,
    },
    cash: 0,
    portfolioValue: 0,
  };
}

function measure(holdings, input) {
  const benchmark = input.benchmark;
  const rows = [];
  for (const raw of holdings || []) {
    const value = amountOf(raw);
    if (value == null || value <= 0) continue;
    const explicit = raw.synthetic ? raw.sector : '';
    const classified = classifySymbol(raw.symbol, {
      overrides: input.overrides,
      published: input.publishedSectors?.[raw.symbol] || input.publishedSectors?.[String(raw.symbol || '').toUpperCase()] || raw.publishedSector || '',
      explicit,
    });
    rows.push({
      symbol: String(raw.symbol || '').toUpperCase(),
      name: raw.name || raw.symbol || '',
      value,
      price: finite(raw.price),
      average: finite(raw.average),
      pnl: finite(raw.pnl),
      beta: finite(raw.beta),
      quantity: finite(raw.quantity),
      lots: raw.lots || null,
      synthetic: Boolean(raw.synthetic),
      ...classified,
    });
  }
  const portfolioValue = rows.reduce((sum, row) => sum + row.value, 0);
  for (const row of rows) row.weight = portfolioValue > 0 ? row.value / portfolioValue : 0;
  const mappedValue = rows.filter((row) => row.sector !== 'Unclassified').reduce((sum, row) => sum + row.value, 0);
  const sectorBook = buildSectors(rows, benchmark.weights, input.settings.riskProfile);
  const names = nameStats(rows, {
    constituents: benchmark.constituents,
    nameCap: input.settings.nameCap,
    heavyweightCap: input.settings.heavyweightCap,
  });
  const groups = groupExposure(rows);
  const themes = themeWeights(rows);
  const clusterPack = input.reuseClusters
    ? { clusters: input.reuseClusters.clusters, clusterStats: input.reuseClusters.clusterStats, notAssessed: [] }
    : clustersFor(rows, input.returns);
  const factors = input.factorBetas || factorExposures(rows, input.returnsBySymbol, input.factors);
  const style = styleScores(rows, input.fundamentals, input.styleBenchmark);
  const notAssessed = [...clusterPack.notAssessed];
  if (!factors) notAssessed.push('Factor sensitivities (USD/INR, crude, India 10-year yield)');
  if (!style) notAssessed.push('Style z-scores');
  if (!input.events) notAssessed.push('Event concentration');
  const macroStats = factors || style
    ? {
      maxFactor: factors ? Math.max(...factors.factors.map((factor) => Math.abs(factor.beta))) : null,
      maxStyle: style ? Math.max(...style.map((item) => Math.abs(item.z))) : null,
    }
    : null;
  return {
    rows,
    portfolioValue,
    coverage: {
      mapped: rows.filter((row) => row.sector !== 'Unclassified').length,
      total: rows.length,
      pct: portfolioValue > 0 ? mappedValue / portfolioValue : 0,
    },
    ...sectorBook,
    names,
    groups,
    themes,
    clusters: clusterPack.clusters,
    clusterStats: clusterPack.clusterStats,
    factors: factors?.factors || null,
    style,
    macroStats,
    notAssessed,
  };
}

function clustersFor(rows, returns) {
  if (!returns?.rows?.length || !returns.symbols?.length) {
    return {
      clusters: [],
      clusterStats: null,
      notAssessed: ['Risk clusters. Daily returns are not on file, so the true-bet count uses effective names.'],
    };
  }
  const { covariance } = ledoitWolf(returns.rows);
  const matrix = correlationFromCovariance(covariance);
  const weights = returns.symbols.map((symbol) => rows.find((row) => row.symbol === symbol)?.weight || 0);
  const clusters = clustersFromCorrelation(returns.symbols, matrix, weights);
  const bets = effectiveBets(covariance);
  const shares = riskShares(weights, covariance);
  const largestShare = shares.length ? Math.max(...shares) : 0;
  return {
    clusters,
    clusterStats: {
      effectiveBets: bets.count,
      participation: bets.participation,
      largest: clusters[0]?.weight || 0,
      topRisk: largestShare,
    },
    notAssessed: [],
  };
}

function applyTrades(rows, trades) {
  const next = rows.map((row) => ({ ...row }));
  for (const trade of trades || []) {
    if (trade.side === 'sell') {
      const row = next.find((item) => item.symbol === trade.symbol);
      if (row) row.value = Math.max(0, row.value - trade.value);
    } else if (trade.side === 'buy' && trade.value > 0) {
      next.push({
        symbol: `${trade.sector} fund`,
        name: `${trade.sector} index fund`,
        value: trade.value,
        sector: trade.sector,
        synthetic: true,
      });
    }
  }
  return next.filter((row) => row.value > 1e-6);
}

function lenses(measured, scored) {
  const score = (key) => scored.pillars.find((pillar) => pillar.key === key)?.score ?? null;
  const over = measured.sectors.filter((sector) => sector.status === 'OVER').length;
  const missing = measured.sectors.filter((sector) => sector.status === 'MISSING').length;
  const flagged = measured.groups.groups.filter((group) => group.flag);
  return {
    names: { score: score('names'), ...measured.names },
    sectors: {
      score: score('sectors'),
      line: `Active share ${Math.round(measured.activeShare * 100)}%. ${over} over the limit. ${missing} major sectors missing.`,
      activeShare: measured.activeShare,
      effectiveSectors: measured.effectiveSectors,
      top3: measured.top3.map((sector) => ({ name: sector.name, weight: sector.weight })),
    },
    clusters: {
      score: score('clusters'),
      assessed: Boolean(measured.clusterStats),
      line: measured.clusterStats
        ? `${measured.rows.length} stocks behave like ${measured.clusterStats.effectiveBets} bets that explain 80% of variance.`
        : 'Not assessed. Price history is not on file.',
      effectiveBets: measured.clusterStats?.effectiveBets ?? null,
      participation: measured.clusterStats?.participation ?? null,
    },
    macroStyle: {
      score: score('macroStyle'),
      assessed: Boolean(measured.macroStats),
      line: measured.macroStats
        ? 'Factor and style inputs are on file.'
        : 'Theme tags come from the symbol map. Factor sensitivities and style z-scores are not assessed.',
    },
    groups: {
      score: score('groups'),
      line: flagged.length
        ? `${flagged.map((group) => group.name).join(', ')} ${flagged.length === 1 ? 'is' : 'are'} at or above 15%.`
        : 'No business group is at 15% or more.',
      flags: flagged,
    },
  };
}

function publicSector(sector) {
  return {
    ...sector,
    holdings: sector.holdings.map((row) => ({
      symbol: row.symbol,
      name: row.name,
      weight: row.weight,
      value: row.value,
      pnl: row.pnl,
      industry: row.industry,
      themes: row.themes,
      group: row.group,
    })),
  };
}

function snapshotSide(measured, scored) {
  return {
    score: scored.total,
    effectiveNames: measured.names?.effectiveNames ?? 0,
    sectors: (measured.sectors || []).filter((sector) => sector.weight > 0).map((sector) => ({
      id: sector.id,
      weight: sector.weight,
    })),
  };
}

function watches(measured) {
  const items = [];
  if (measured.coverage.pct < COVERAGE_MIN) {
    items.push(`Sector coverage is ${Math.round(measured.coverage.pct * 100)}%, below 90%.`);
  }
  for (const sector of measured.sectors) {
    if (sector.status === 'OVER') items.push(`${sector.name} is over its limit.`);
  }
  for (const group of measured.groups.groups) {
    if (group.flag) items.push(`${group.name} is ${Math.round(group.weight * 100)}% of the portfolio.`);
  }
  return items;
}

function finite(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}
