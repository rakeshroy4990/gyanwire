import { capFor } from './names.js';
import { COVERAGE_MIN, GRADE_BANDS, HEAVYWEIGHT_CAP, NAME_CAP, PILLAR_WEIGHTS, clamp } from './thresholds.js';

function linear(value, zeroAt, fullAt) {
  if (fullAt === zeroAt || value == null || !Number.isFinite(value)) return 0;
  return clamp(((value - zeroAt) / (fullAt - zeroAt)) * 100, 0, 100);
}

export function scoreBook(measured, settings = {}) {
  if (!measured.rows.length) {
    return { total: null, grade: null, graded: false, pillars: [] };
  }
  const pillars = [];
  const names = namesPillar(measured, settings);
  pillars.push(names);
  pillars.push(sectorsPillar(measured, settings));
  if (measured.clusterStats) pillars.push(clusterPillar(measured));
  if (measured.macroStats) pillars.push(macroPillar(measured));
  pillars.push(groupsPillar(measured));

  const rounded = pillars.map((pillar) => ({ ...pillar, score: Math.round(pillar.score) }));
  const weightSum = rounded.reduce((sum, pillar) => sum + pillar.weight, 0);
  const total = Math.round(rounded.reduce((sum, pillar) => sum + pillar.score * pillar.weight, 0) / weightSum);
  const graded = measured.coverage.pct >= COVERAGE_MIN - 1e-12;
  return {
    total: graded ? total : null,
    grade: graded ? gradeFor(total) : null,
    graded,
    indicative: total,
    pillars: rounded,
  };
}

function gradeFor(total) {
  for (const [floor, label] of GRADE_BANDS) {
    if (total >= floor) return label;
  }
  return 'Highly concentrated';
}

function namesPillar(measured, settings) {
  const { names, rows } = measured;
  const largest = names.ranked[0];
  const cap = largest
    ? capFor(largest.symbol, settings.constituents || {}, settings.nameCap ?? NAME_CAP, settings.heavyweightCap ?? HEAVYWEIGHT_CAP)
    : NAME_CAP;
  const score = (
    linear(names.effectiveNames, 3, 15)
    + linear(names.top1, cap + 0.15, cap)
    + linear(names.top5, 0.75, 0.4)
  ) / 3;
  return {
    key: 'names',
    label: 'Names',
    weight: weightOf('names'),
    score,
    note: 'Effective names run from 0 at 3 to 100 at 15. The largest name and the top 5 lose points once they clear their caps.',
  };
}

function sectorsPillar(measured, settings) {
  const overs = measured.sectors.filter((sector) => sector.status === 'OVER');
  const missing = measured.sectors.filter((sector) => sector.status === 'MISSING');
  const intent = settings.intent || {};
  const overPenalty = overs.reduce((sum, sector) => sum + (intent[sector.id] ? 12.5 : 25), 0);
  const missingPenalty = missing.length * 20;
  const score = (
    linear(measured.activeShare, 0.5, 0.1)
    + clamp(100 - overPenalty, 0, 100)
    + clamp(100 - missingPenalty, 0, 100)
    + linear(measured.effectiveSectors, 2, 8)
  ) / 4;
  return {
    key: 'sectors',
    label: 'Sectors',
    weight: weightOf('sectors'),
    score,
    note: 'Active share, sectors over their limit, missing major sectors, and effective sectors. An intentional tilt keeps the flag and halves that sector’s penalty.',
  };
}

function clusterPillar(measured) {
  const stats = measured.clusterStats;
  const ratio = measured.rows.length ? stats.effectiveBets / measured.rows.length : 0;
  const score = (
    linear(ratio, 0.1, 0.45)
    + linear(stats.largest, 0.55, 0.2)
    + linear(stats.topRisk, 0.5, 0.2)
  ) / 3;
  return {
    key: 'clusters',
    label: 'Risk clusters',
    weight: weightOf('clusters'),
    score,
    note: 'Principal components that explain 80% of variance, divided by the number of holdings, plus the largest cluster and the largest risk share.',
  };
}

function macroPillar(measured) {
  const stats = measured.macroStats;
  const factorScore = stats.maxFactor == null ? null : linear(stats.maxFactor, 1.2, 0.3);
  const styleScore = stats.maxStyle == null ? null : linear(stats.maxStyle, 2, 1);
  const parts = [factorScore, styleScore].filter((value) => value != null);
  const score = parts.reduce((sum, value) => sum + value, 0) / parts.length;
  return {
    key: 'macroStyle',
    label: 'Macro and style',
    weight: weightOf('macroStyle'),
    score,
    note: 'The largest factor sensitivity and any style z-score beyond one standard deviation.',
  };
}

function groupsPillar(measured) {
  const parts = [linear(measured.groups.maxGroup, 0.35, 0.1)];
  if (measured.groups.smallShare != null) parts.push(linear(measured.groups.smallShare, 0.4, 0.1));
  const score = parts.reduce((sum, value) => sum + value, 0) / parts.length;
  return {
    key: 'groups',
    label: 'Groups and other',
    weight: weightOf('groups'),
    score,
    note: 'Largest business-group weight, and the small and micro-cap share when enough market-cap tags are on file.',
  };
}

function weightOf(key) {
  return PILLAR_WEIGHTS.find(([name]) => name === key)?.[1] ?? 0;
}
