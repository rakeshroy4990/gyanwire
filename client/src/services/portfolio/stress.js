import { THRESHOLDS as T } from './thresholds.js';

/** Loss if the benchmark moves by STRESS_SHOCK, using only holdings that have a beta. */
export function stressTest(measured) {
  if (!measured?.rows?.length) return null;
  let loss = 0;
  let skipped = 0;
  let covered = 0;
  for (const row of measured.rows) {
    if (row.beta == null) {
      skipped += 1;
      continue;
    }
    loss += row.value * row.beta * T.STRESS_SHOCK;
    covered += 1;
  }
  if (!covered) return null;
  const amount = Math.abs(loss);
  const base = measured.totalValue || measured.holdingsValue;
  return {
    shock: T.STRESS_SHOCK,
    loss: amount,
    pct: base ? amount / base : null,
    skipped,
    covered,
  };
}

/** Yearly dividend from yields on file. Null when no holding has a yield. */
export function dividendEstimate(measured) {
  if (!measured?.rows?.length) return null;
  let yearly = 0;
  let used = 0;
  let skipped = 0;
  for (const row of measured.rows) {
    if (row.dividendYield == null) {
      skipped += 1;
      continue;
    }
    yearly += row.value * row.dividendYield;
    used += 1;
  }
  if (!used || !(yearly > 0)) return null;
  return { yearly, used, skipped };
}
