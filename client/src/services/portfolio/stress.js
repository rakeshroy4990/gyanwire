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

/** Cash dividend for one holding. Shares times the dividend per share stays put when the price moves. */
function yearlyCash(row) {
  const qty = Number(row.quantity);
  const perShare = Number(row.dividendPerShare);
  if (Number.isFinite(qty) && qty > 0 && Number.isFinite(perShare) && perShare >= 0) {
    return qty * perShare;
  }
  if (row.dividendYield == null) return null;
  return (row.value || 0) * row.dividendYield;
}

function byInvested(a, b) {
  const left = a.invested == null ? -1 : a.invested;
  const right = b.invested == null ? -1 : b.invested;
  if (right !== left) return right - left;
  return (b.value || 0) - (a.value || 0) || a.symbol.localeCompare(b.symbol);
}

/**
 * Yearly dividend from yields on file.
 * monthly is that year split into 12 equal parts, not a calendar of pay dates.
 * yieldOnInvested is the year divided by the money invested in the whole book.
 */
export function dividendEstimate(measured) {
  if (!measured?.rows?.length) return null;
  let yearly = 0;
  let used = 0;
  let invested = 0;
  let investedKnown = false;
  let bookValue = 0;
  const missing = [];
  const payers = [];
  for (const row of measured.rows) {
    const value = row.value || 0;
    bookValue += value;
    if (row.invested != null) {
      invested += row.invested;
      investedKnown = true;
    }
    const rowYearly = yearlyCash(row);
    if (rowYearly == null) {
      missing.push({
        symbol: row.symbol,
        name: row.name || '',
        invested: row.invested ?? null,
        value: row.value ?? null,
      });
      continue;
    }
    yearly += rowYearly;
    used += 1;
    payers.push({
      symbol: row.symbol,
      name: row.name || '',
      invested: row.invested ?? null,
      value: row.value ?? null,
      yield: row.dividendYield ?? null,
      dividendPerShare: Number.isFinite(Number(row.dividendPerShare)) ? Number(row.dividendPerShare) : null,
      yearly: rowYearly,
      monthly: rowYearly / 12,
      onInvested: row.invested > 0 ? rowYearly / row.invested : null,
    });
  }
  missing.sort(byInvested);
  payers.sort((a, b) => b.yearly - a.yearly || a.symbol.localeCompare(b.symbol));
  for (const row of payers) {
    row.share = yearly > 0 ? row.yearly / yearly : null;
  }
  const result = {
    yearly,
    monthly: yearly / 12,
    used,
    skipped: missing.length,
    missing,
    payers,
    invested: investedKnown ? invested : null,
    bookValue,
    yieldOnInvested: investedKnown && invested > 0 ? yearly / invested : null,
    yieldOnValue: bookValue > 0 ? yearly / bookValue : null,
  };
  if (!used || !(yearly > 0)) {
    if (!missing.length) return null;
    return { ...result, yearly: 0, monthly: 0 };
  }
  return result;
}
