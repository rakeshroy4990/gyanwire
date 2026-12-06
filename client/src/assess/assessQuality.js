import { toneFor } from './shape.js';
import { ASSESS_THRESHOLDS as T } from './thresholds.js';

function pts(value, pass, { invert = false, halfRatio = 0.85 } = {}) {
  if (value == null) return { points: null, max: 10, lost: 0, reason: null };
  const ok = invert ? value <= pass : value >= pass;
  if (ok) return { points: 10, max: 10, lost: 0, reason: null };
  const soft = invert
    ? value <= pass / halfRatio
    : value >= pass * halfRatio;
  if (soft) {
    return {
      points: 5,
      max: 10,
      lost: 5,
      reason: invert
        ? `${label(value)} is above ${pass}`
        : `${label(value)} is below ${pass}`,
    };
  }
  return {
    points: 0,
    max: 10,
    lost: 10,
    reason: invert
      ? `Debt/equity ${value} is above ${pass}`
      : `Value ${value} misses ${pass}`,
  };
}

function label(value) {
  return typeof value === 'number' ? String(Math.round(value * 10) / 10) : String(value);
}

function rule(name, result, customReason) {
  return {
    name,
    points: result.points,
    max: result.max,
    lost: result.points == null ? 0 : result.lost,
    skipped: result.points == null,
    reason: result.points == null ? null : (customReason || result.reason),
  };
}

/**
 * @param {import('./providers/types.js').Fundamentals} f
 */
export function assessQuality(f) {
  if (!f) {
    return {
      kind: 'quality',
      state: 'error',
      verdict: null,
      tone: 'neutral',
      headline: "Couldn't load",
      reasons: ["Couldn't load data"],
      confidence: 'low',
      asOf: null,
      source: 'assess',
      detail: { score: null, buckets: [] },
    };
  }

  const bank = T.quality.bank;
  const rules = [];

  // Profitability
  if (f.isFinancial) {
    rules.push(rule('ROE', pts(f.roe, bank.roe_min), f.roe != null && f.roe < bank.roe_min ? `ROE ${f.roe} is below ${bank.roe_min}` : null));
    rules.push(rule('ROA', pts(f.roa, bank.roa_min), f.roa != null && f.roa < bank.roa_min ? `ROA ${f.roa} is below ${bank.roa_min}` : null));
  } else {
    rules.push(rule('ROE', pts(f.roe, T.quality.roe_min), f.roe != null && f.roe < T.quality.roe_min ? `ROE ${f.roe} is below ${T.quality.roe_min}` : null));
    rules.push(rule('ROCE', pts(f.roce, T.quality.roce_min), f.roce != null && f.roce < T.quality.roce_min ? `ROCE ${f.roce} is below ${T.quality.roce_min}` : null));
  }

  // Growth
  rules.push(rule('Sales CAGR', pts(f.sales_cagr_5y, T.quality.sales_cagr_min), f.sales_cagr_5y != null && f.sales_cagr_5y < T.quality.sales_cagr_min ? `Sales CAGR ${f.sales_cagr_5y} is below ${T.quality.sales_cagr_min}` : null));
  rules.push(rule('Profit CAGR', pts(f.profit_cagr_5y, T.quality.profit_cagr_min), f.profit_cagr_5y != null && f.profit_cagr_5y < T.quality.profit_cagr_min ? `Profit CAGR ${f.profit_cagr_5y} is below ${T.quality.profit_cagr_min}` : null));

  // Balance sheet
  if (f.isFinancial) {
    rules.push(rule('GNPA', pts(f.gnpa, bank.gnpa_max, { invert: true }), f.gnpa != null && f.gnpa > bank.gnpa_max ? `GNPA ${f.gnpa} is above ${bank.gnpa_max}` : null));
    rules.push(rule('NIM', pts(f.nim, bank.nim_min), f.nim != null && f.nim < bank.nim_min ? `NIM ${f.nim} is below ${bank.nim_min}` : null));
  } else {
    rules.push(rule('Debt/equity', pts(f.debt_to_equity, T.quality.de_max, { invert: true }), f.debt_to_equity != null && f.debt_to_equity > T.quality.de_max ? `Debt/equity ${f.debt_to_equity} is above ${T.quality.de_max}` : null));
    rules.push(rule('Interest cover', pts(f.interest_coverage, T.quality.icr_min), f.interest_coverage != null && f.interest_coverage < T.quality.icr_min ? `Interest cover ${f.interest_coverage} is below ${T.quality.icr_min}` : null));
  }

  // Cash & consistency
  if (f.isFinancial) {
    const loss = f.loss_years_5y;
    if (loss == null) rules.push(rule('Loss years', { points: null, max: 20, lost: 0 }));
    else if (loss === 0) rules.push(rule('Loss years', { points: 20, max: 20, lost: 0 }));
    else rules.push(rule('Loss years', { points: 0, max: 20, lost: 20 }, `Loss years ${loss} in 5y`));
  } else {
    rules.push(rule('CFO/PAT', pts(f.cfo_to_pat_3y, T.quality.cfo_pat_min), f.cfo_to_pat_3y != null && f.cfo_to_pat_3y < T.quality.cfo_pat_min ? `CFO/PAT ${f.cfo_to_pat_3y} is below ${T.quality.cfo_pat_min}` : null));
    const loss = f.loss_years_5y;
    if (loss == null) rules.push(rule('Loss years', { points: null, max: 10, lost: 0 }));
    else if (loss === 0) rules.push(rule('Loss years', { points: 10, max: 10, lost: 0 }));
    else rules.push(rule('Loss years', { points: 0, max: 10, lost: 10 }, `Loss years ${loss} in 5y`));
  }

  // Ownership — exclude whole bucket if promoter_holding is null
  const ownership = [];
  if (f.promoter_holding == null) {
    // exclude bucket
  } else {
    ownership.push(rule(
      'Pledge',
      pts(f.promoter_pledge ?? 0, T.quality.pledge_max, { invert: true }),
      f.promoter_pledge != null && f.promoter_pledge > T.quality.pledge_max
        ? `Pledge ${f.promoter_pledge}% is above ${T.quality.pledge_max}%`
        : null,
    ));
    const chg = f.promoter_holding_change_1y;
    if (chg == null) ownership.push(rule('Promoter change', { points: null, max: 10, lost: 0 }));
    else if (chg >= -2) ownership.push(rule('Promoter change', { points: 10, max: 10, lost: 0 }));
    else ownership.push(rule('Promoter change', { points: 0, max: 10, lost: 10 }, `Promoter change ${chg} pts`));
  }

  const scored = [...rules, ...ownership].filter((r) => !r.skipped);
  const earned = scored.reduce((sum, r) => sum + (r.points || 0), 0);
  const max = scored.reduce((sum, r) => sum + r.max, 0) || 1;
  const score = Math.round((earned / max) * 100);

  let verdict = 'fail';
  if (score >= T.quality.pass) verdict = 'pass';
  else if (score >= T.quality.watch) verdict = 'watch';

  const pledge = f.promoter_pledge;
  if (pledge != null && pledge > T.quality.pledge_fail) verdict = 'fail';

  const losses = scored
    .filter((r) => r.lost > 0)
    .sort((a, b) => b.lost - a.lost);
  const reasons = losses.length
    ? losses.slice(0, 2).map((r) => (r.reason || r.name).slice(0, 60))
    : ['All 5 checks pass'];

  let confidence = 'high';
  const skipped = [...rules, ...ownership].filter((r) => r.skipped).length;
  if (skipped >= 3) confidence = 'low';
  else if (skipped > 0) confidence = 'medium';

  // Bucket display: 5 buckets of relative points
  const buckets = [
    { key: 'profitability', rules: rules.slice(0, 2) },
    { key: 'growth', rules: rules.slice(2, 4) },
    { key: 'balance', rules: rules.slice(4, 6) },
    { key: 'cash', rules: rules.slice(6) },
    { key: 'ownership', rules: ownership },
  ].map((bucket) => {
    const active = bucket.rules.filter((r) => !r.skipped);
    if (!active.length) return { key: bucket.key, points: null, max: 20, ratio: null };
    const bEarned = active.reduce((s, r) => s + (r.points || 0), 0);
    const bMax = active.reduce((s, r) => s + r.max, 0) || 1;
    return { key: bucket.key, points: bEarned, max: bMax, ratio: bEarned / bMax };
  });

  return {
    kind: 'quality',
    state: 'ready',
    verdict,
    tone: toneFor(verdict),
    headline: `${verdict[0].toUpperCase()}${verdict.slice(1)} · ${score}/100`.slice(0, 40),
    reasons,
    confidence,
    asOf: f.asOf,
    source: f.source,
    detail: {
      score,
      buckets,
      checklist: [...rules, ...ownership],
      pledgeOverride: pledge != null && pledge > T.quality.pledge_fail,
    },
  };
}
