import { portfolioCorrelation, priorCorrelation } from './priors.js';
import { clamp, MAX_NEW_SECTOR } from './thresholds.js';
import { LIQUID_NAMES } from './universe.js';

const BASE_WEIGHTS = {
  decorrelation: 0.3,
  hedgeValue: 0.2,
  valuation: 0.2,
  earningsOutlook: 0.15,
  trend: 0.15,
};

const RED_WEIGHTS = {
  decorrelation: 0.4,
  hedgeValue: 0.35,
  valuation: 0.1,
  earningsOutlook: 0.08,
  trend: 0.07,
};

export function rankCandidates(gaps, sectors, { signals = {}, regime = 'normal' } = {}) {
  const held = sectors.map((sector) => ({ id: sector.id, weight: sector.weight }));
  const largest = [...sectors].filter((sector) => sector.weight > 0).sort((a, b) => b.weight - a.weight)[0];
  const scheme = regime === 'red' ? RED_WEIGHTS : BASE_WEIGHTS;
  return gaps.map((gap) => {
    const corr = signals.correlation?.[gap.sector] ?? portfolioCorrelation(gap.sector, held);
    const largestCorr = largest ? (signals.correlation?.[`${gap.sector}|${largest.id}`] ?? priorCorrelation(gap.sector, largest.id)) : corr;
    const parts = {
      decorrelation: scaleCorr(corr),
      hedgeValue: scaleCorr(largestCorr),
      valuation: inverse(signals.valuation?.[gap.sector]),
      earningsOutlook: unit(signals.earnings?.[gap.sector]),
      trend: unit(signals.trend?.[gap.sector]),
    };
    const active = Object.entries(scheme).filter(([key]) => parts[key] != null);
    const weightSum = active.reduce((sum, [, weight]) => sum + weight, 0);
    const raw = weightSum
      ? active.reduce((sum, [key, weight]) => sum + (weight / weightSum) * parts[key], 0)
      : null;
    const program = Math.min(gap.gap, MAX_NEW_SECTOR);
    const tranches = regime === 'red' ? [] : splitTranches(program);
    const examples = LIQUID_NAMES[gap.sector] || [];
    return {
      sector: gap.sector,
      diversifier: raw == null ? null : Math.round(raw * 100),
      breakdown: {
        decorrelation: score100(parts.decorrelation),
        hedgeValue: score100(parts.hedgeValue),
        valuation: score100(parts.valuation),
        earningsOutlook: score100(parts.earningsOutlook),
        trend: score100(parts.trend),
      },
      skipped: Object.entries(parts).filter(([, value]) => value == null).map(([key]) => key),
      suggestedRange: { now: tranches[0]?.weight || 0, ceiling: program },
      path: examples.length
        ? `A sector index fund is the lower single-name risk way to start. Liquid names to review later: ${examples.join(', ')}.`
        : 'A sector index fund is the lower single-name risk way to start.',
      examples,
      tranches,
      skipReason: regime === 'red' ? 'Steps wait while the market regime is marked weak.' : '',
      gap: gap.gap,
      yours: gap.yours,
      bench: gap.bench,
      correlationBasis: signals.correlation ? 'supplied' : 'prior',
    };
  }).sort((a, b) => (b.diversifier ?? -1) - (a.diversifier ?? -1) || b.gap - a.gap);
}

function scaleCorr(corr) {
  if (corr == null || !Number.isFinite(corr)) return null;
  return clamp((1 - corr) / 2, 0, 1);
}

function inverse(percentile) {
  if (percentile == null || !Number.isFinite(percentile)) return null;
  return clamp(1 - percentile, 0, 1);
}

function unit(value) {
  if (value == null || !Number.isFinite(value)) return null;
  return clamp(value, 0, 1);
}

function score100(value) {
  return value == null ? null : Math.round(value * 100);
}

export function splitTranches(program) {
  if (!(program > 0)) return [];
  const cuts = [0.4, 0.3, 0.3];
  return cuts.map((cut, index) => ({
    step: index + 1,
    weight: program * cut,
    afterWeeks: index * 2,
  }));
}

export function fundingNote(candidate, { cash = 0, portfolioValue = 0, overSectors = [] } = {}) {
  const first = (candidate.tranches[0]?.weight || candidate.suggestedRange.ceiling) * portfolioValue;
  if (cash > 0 && cash + 1e-9 >= first) return 'Fund this from idle cash.';
  if (overSectors.length) {
    return `Fund this by reviewing trims in ${overSectors.join(', ')}. Where tax lots are on file, long-term losses come first.`;
  }
  return 'There is no idle cash and no sector over its limit. New money would be required.';
}
