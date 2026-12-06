import { percentText } from './metrics.js';
import { THRESHOLDS as T } from './thresholds.js';

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

function linear(value, zeroAt, fullAt) {
  if (fullAt === zeroAt || value == null || !Number.isFinite(value)) return 0;
  return clamp(((value - zeroAt) / (fullAt - zeroAt)) * 100, 0, 100);
}

/** 100 inside 5–15%. Falls to 0 at 0% and at 35%. Cash is not a score pillar. */
export function cashDeploymentScore(cashPct) {
  if (cashPct == null || !Number.isFinite(cashPct)) return null;
  if (cashPct >= T.CASH_BAND_LOW && cashPct <= T.CASH_BAND_HIGH) return 100;
  if (cashPct <= 0 || cashPct >= T.CASH_SCORE_ZERO) return 0;
  if (cashPct < T.CASH_BAND_LOW) return linear(cashPct, 0, T.CASH_BAND_LOW);
  return linear(cashPct, T.CASH_SCORE_ZERO, T.CASH_BAND_HIGH);
}

export const PILLAR_FOR = {
  'tiny-positions': 'concentration',
  'single-stock': 'concentration',
  'sector-concentration': 'concentration',
  'top5-heavy': 'concentration',
  'deep-losers': 'quality',
  'negative-news': 'momentum',
};

function weightPercent(ratio) {
  return (ratio || 0) * 100;
}

function diversificationScore(measured) {
  const nScore = clamp((measured.effectiveN - T.EFFECTIVE_N_ZERO) / (T.EFFECTIVE_N_FULL - T.EFFECTIVE_N_ZERO), 0, 1) * 100;
  const coverage = measured.sectorCoverage;
  const dropSectors = coverage != null && coverage < T.SECTOR_COVERAGE_MIN;
  if (dropSectors || measured.effectiveN == null) {
    return {
      score: measured.effectiveN == null ? 0 : nScore,
      note: dropSectors
        ? `Sector data covers ${percentText(coverage)} of equity, so the sector count is left out. Effective holdings run from 0 at 5 names to 100 at 25.`
        : 'Effective holdings run from 0 at 5 names to 100 at 25.',
    };
  }
  const sScore = clamp(
    (measured.sectors - 2) / (T.MIN_SECTORS_GOOD - 2),
    0,
    1,
  ) * 100;
  return {
    score: (nScore + sScore) / 2,
    note: 'Effective holdings run from 0 at 5 names to 100 at 25, averaged with mapped sectors that reach 100 at 7.',
  };
}

function concentrationScore(measured) {
  let stockPenalty = 0;
  for (const row of measured.rows) {
    if (row.inScore === false) continue;
    const weight = weightPercent(row.weight);
    if (weight > weightPercent(T.SINGLE_STOCK_OK)) stockPenalty += 5 * (weight - weightPercent(T.SINGLE_STOCK_OK));
  }
  stockPenalty = Math.min(35, stockPenalty);

  const coverageLow = measured.sectorCoverage != null && measured.sectorCoverage < T.SECTOR_COVERAGE_MIN;
  const maxSector = weightPercent(measured.sectorWeights[0]?.weight || 0);
  const sectorPenalty = coverageLow || maxSector <= 30 ? 0 : Math.min(30, 3 * (maxSector - 30));

  const top5 = weightPercent(measured.top5);
  const top5Penalty = top5 > 50 ? Math.min(20, 2 * (top5 - 50)) : 0;

  const tiny = measured.tinySharePct;
  const hygienePenalty = tiny != null && tiny > T.TINY_SHARE_OK
    ? Math.min(15, 0.75 * (tiny - T.TINY_SHARE_OK))
    : 0;

  return {
    score: clamp(100 - stockPenalty - sectorPenalty - top5Penalty - hygienePenalty, 0, 100),
    note: 'Starts at 100. Points come off for a holding over 7%, a mapped sector over 30%, a top 5 over 50%, and too many holdings under 1%.',
  };
}

function qualityScore(measured) {
  if (measured.profitRatio == null) return null;
  const cushion = Math.max(0, 30 - 6 * measured.deepLosers.length);
  return {
    score: measured.profitRatio * 70 + cushion,
    note: 'The share of holdings in profit counts for 70 points. Each holding down more than 25% takes 6 points off the remaining 30.',
  };
}

function momentumScore(measured, news) {
  const items = news || [];
  if (!items.length) return null;
  const negative = new Set(
    items.filter((item) => item?.negative).map((item) => String(item.symbol || '').toUpperCase()),
  );
  const rows = measured.rows.filter((row) => row.inScore !== false);
  if (!rows.length) return null;
  const clean = rows.filter((row) => {
    const down = (row.dayChangeRatio != null && row.dayChangeRatio < 0)
      || (row.dayChangeRatio == null && row.dayChange != null && row.dayChange < 0);
    return !down && !negative.has(row.symbol.toUpperCase());
  }).length;
  return {
    score: (clean / rows.length) * 100,
    note: 'Share of holdings without negative news or a down day. Left out when there is no news to read.',
  };
}

export function scoreConfidence(measured, { news } = {}) {
  const gaps = [];
  const coverage = measured?.sectorCoverage;
  if (coverage != null && coverage < T.SECTOR_COVERAGE_MIN) {
    gaps.push(`Sector data covers ${percentText(coverage)} of equity`);
  }
  if (news == null) gaps.push('News is not loaded');
  const unclassified = (measured?.rows || []).some((row) => row.assetClass === 'other');
  if (unclassified) gaps.push('Some holdings are not tagged as a stock, fund, ETF, or gold bond');
  const lowCoverage = coverage != null && coverage < 0.5;
  let level = 'High';
  if (lowCoverage || gaps.length >= 2) level = 'Low';
  else if (gaps.length === 1) level = 'Medium';
  return {
    level,
    reason: gaps[0] || 'Sector data covers the equity in this book',
    gaps,
  };
}

/**
 * Weighted health score. Cash is not a pillar. A pillar with no data is left out and the other weights are rescaled.
 * Returns null when there is nothing priced to score.
 */
export function scorePortfolio(measured, { news = [] } = {}) {
  if (!measured?.holdings) return null;
  const pillars = [];
  const diversification = diversificationScore(measured);
  pillars.push({
    key: 'diversification',
    label: 'Diversification',
    score: diversification.score,
    weight: 30,
    note: diversification.note,
  });
  const concentration = concentrationScore(measured);
  pillars.push({
    key: 'concentration',
    label: 'Concentration and position hygiene',
    score: concentration.score,
    weight: 30,
    note: concentration.note,
  });
  const quality = qualityScore(measured);
  if (quality) {
    pillars.push({
      key: 'quality',
      label: 'Holding quality',
      score: quality.score,
      weight: 30,
      note: quality.note,
    });
  }
  const momentum = momentumScore(measured, news);
  if (momentum) {
    pillars.push({
      key: 'momentum',
      label: 'Momentum and news',
      score: momentum.score,
      weight: 10,
      note: momentum.note,
    });
  }

  const rounded = pillars.map((pillar) => ({ ...pillar, score: Math.round(pillar.score) }));
  const weightSum = rounded.reduce((total, pillar) => total + pillar.weight, 0);
  const total = Math.round(rounded.reduce((sum, pillar) => sum + pillar.score * pillar.weight, 0) / weightSum);
  return {
    total,
    pillars: rounded,
    scoreVersion: T.SCORE_VERSION,
    confidence: scoreConfidence(measured, { news }),
  };
}

export function scoreTone(total) {
  if (total == null) return 'mixed';
  if (total >= T.SCORE_GOOD) return 'good';
  if (total >= T.SCORE_MIXED) return 'mixed';
  return 'caution';
}
