import { THRESHOLDS as T } from './thresholds.js';

/** First matching label wins. */
export function pickPersonality(measured, score) {
  if (!measured?.holdings) return null;
  const top5 = measured.top5 ?? 0;
  const profit = measured.profitRatio ?? 0;
  const tiny = measured.tinyRatio ?? 0;
  if (top5 >= T.TOP5_WARN && profit >= T.PROFIT_RATIO_GOOD) {
    return {
      id: 'concentrated-compounder',
      label: 'Concentrated Compounder',
      note: 'A few positions carry the book, and most of them are in profit.',
    };
  }
  if (measured.cashPct != null && measured.cashPct >= T.CASH_HIGH) {
    return {
      id: 'cash-heavy-waiter',
      label: 'Cash-Heavy Waiter',
      note: 'A large share of the account is sitting in cash.',
    };
  }
  if (tiny >= T.TINY_COUNT_WARN) {
    return {
      id: 'scattered-collector',
      label: 'Scattered Collector',
      note: 'Many positions are too small to move the book.',
    };
  }
  if ((score?.total ?? 0) >= T.SCORE_GOOD) {
    return {
      id: 'balanced-builder',
      label: 'Balanced Builder',
      note: 'Diversification, concentration, and results are in a healthy range.',
    };
  }
  if (measured.deepLosers.length >= T.DEEP_LOSS_COUNT_WARN) {
    return {
      id: 'recovery-project',
      label: 'Recovery Project',
      note: 'Several holdings are down more than 25% from the average price.',
    };
  }
  return {
    id: 'steady-investor',
    label: 'Steady Investor',
    note: 'No single pattern dominates this book.',
  };
}

/** What would have to change for the next label in the first-match chain. */
export function personalityGap(measured, score, roadmap) {
  const current = pickPersonality(measured, score);
  if (!current || !measured?.holdings) return null;
  const steps = roadmap?.steps || [];
  const tiny = measured.tinyRatio ?? 0;
  if (current.id === 'scattered-collector') {
    const match = steps.filter((step) => step.id === 'consolidate-tiny');
    return {
      id: current.id,
      current: current.label,
      why: `${percent(tiny)} of holdings are under 1%.`,
      next: 'Balanced Builder',
      conditionToLeave: 'Get the share of holdings under 1% below 25%. The score penalty eases once that share is 10% or less. Those two lines are different on purpose.',
      stepsToReach: match.length,
      fixId: 'consolidate-tiny',
    };
  }
  if (current.id === 'concentrated-compounder') {
    return {
      id: current.id,
      current: current.label,
      why: `The top 5 are ${percent(measured.top5)} and ${percent(measured.profitRatio)} of holdings with a return are in profit.`,
      next: 'Balanced Builder',
      conditionToLeave: 'Get the top 5 under 50%, or let the profit share fall under 60%.',
      stepsToReach: steps.filter((step) => step.id === 'trim-top5' || step.id === 'trim-oversized').length,
      fixId: steps.some((step) => step.id === 'trim-top5') ? 'trim-top5' : 'trim-oversized',
    };
  }
  if (current.id === 'cash-heavy-waiter') {
    return {
      id: current.id,
      current: current.label,
      why: `Cash is ${percent(measured.cashPct)} of the account. Cash is not part of the health score.`,
      next: 'Steady Investor',
      conditionToLeave: 'This label changes when cash is under 20% of the account.',
      stepsToReach: 0,
      fixId: null,
    };
  }
  if (current.id === 'recovery-project') {
    return {
      id: current.id,
      current: current.label,
      why: `${measured.deepLosers.length} holdings are down more than 25%.`,
      next: 'Steady Investor',
      conditionToLeave: 'The label changes when fewer than 3 holdings are down more than 25%. That is a watch, not an exit.',
      stepsToReach: 0,
      fixId: 'review-losers',
    };
  }
  if (current.id === 'balanced-builder') {
    return {
      id: current.id,
      current: current.label,
      why: `Health is ${score?.total}.`,
      next: null,
      conditionToLeave: 'This is the healthy label. It stays while the score is 75 or more and no earlier pattern matches.',
      stepsToReach: 0,
      fixId: null,
    };
  }
  return {
    id: current.id,
    current: current.label,
    why: current.note,
    next: 'Balanced Builder',
    conditionToLeave: 'The Balanced Builder label needs a health score of 75 or more, without an earlier pattern matching first.',
    stepsToReach: steps.length,
    fixId: steps[0]?.id || null,
  };
}

function percent(ratio) {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  const value = ratio * 100;
  const digits = Math.abs(value - Math.round(value)) < 0.05 ? 0 : 1;
  return `${value.toFixed(digits)}%`;
}
