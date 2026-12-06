import { formatInrRange, toneFor } from './shape.js';
import { ASSESS_THRESHOLDS as T } from './thresholds.js';

function avg(a, b) {
  if (a != null && b != null) return (a + b) / 2;
  return a ?? b ?? null;
}

function fairPe(f) {
  const own = avg(f.pe_median_5y, f.pe_median_10y);
  const sector = f.sector_pe_median;
  const wOwn = T.valuation.weight_own_history;
  const wSec = T.valuation.weight_sector;
  let pe = null;
  if (own != null && sector != null) pe = wOwn * own + wSec * sector;
  else pe = own ?? sector;
  if (pe == null) return null;
  return Math.min(pe, T.valuation.pe_cap);
}

function methodPe(f) {
  if (f.eps_ttm == null) return null;
  const pe = fairPe(f);
  if (pe == null) return null;
  const fv = f.eps_ttm * pe;
  const reasons = [];
  if (f.pe != null && f.pe_median_5y != null) {
    reasons.push(`P/E ${Number(f.pe).toFixed(1)} vs 5y median ${Number(f.pe_median_5y).toFixed(1)}`);
  }
  return { fv, method: 'pe', rough: false, reasons };
}

function methodJustPb(f) {
  if (f.bookValue == null || f.roe == null) return null;
  const g = T.valuation.growth;
  const ke = T.valuation.cost_of_equity;
  if (!(ke > g)) return null;
  let justPB = (f.roe / 100 - g) / (ke - g);
  if (f.pb_median_5y != null) justPB = Math.min(justPB, 2 * f.pb_median_5y);
  const fv = f.bookValue * justPB;
  return {
    fv,
    method: 'just_pb',
    rough: false,
    reasons: [`Justified P/B ${justPB.toFixed(2)} · book ₹${Math.round(f.bookValue).toLocaleString('en-IN')}`],
    justPB,
  };
}

function methodGraham(f) {
  if (f.eps_ttm == null || f.profit_cagr_5y == null) return null;
  const growth = Math.min(f.profit_cagr_5y, 15);
  const multiple = 8.5 + 2 * growth;
  return {
    fv: f.eps_ttm * multiple,
    method: 'graham',
    rough: true,
    reasons: [`Graham multiple ${multiple.toFixed(1)} on EPS ${f.eps_ttm}`],
  };
}

function within25(a, b) {
  const mid = (a + b) / 2;
  if (!(mid > 0)) return false;
  return Math.abs(a - b) / mid <= 0.25;
}

/**
 * @param {import('./providers/types.js').Fundamentals} f
 * @param {string} [today]
 */
export function assessValuation(f, today = f?.asOf) {
  if (!f || f.price == null) {
    return {
      kind: 'valuation',
      state: 'error',
      verdict: null,
      tone: 'neutral',
      headline: "Couldn't load",
      reasons: ['missing earnings or book value'],
      confidence: 'low',
      asOf: f?.asOf || null,
      source: f?.source || 'assess',
      detail: {},
    };
  }

  const methods = [];
  const m1 = methodPe(f);
  if (m1) methods.push(m1);
  if (f.isFinancial) {
    const m2 = methodJustPb(f);
    if (m2) methods.push(m2);
  } else {
    const m3 = methodGraham(f);
    if (m3) methods.push(m3);
  }

  if (!methods.length) {
    return {
      kind: 'valuation',
      state: 'error',
      verdict: null,
      tone: 'neutral',
      headline: "Couldn't load",
      reasons: ['missing earnings or book value'],
      confidence: 'low',
      asOf: f.asOf || null,
      source: f.source || 'assess',
      detail: {},
    };
  }

  const fvs = methods.map((m) => m.fv);
  const mid = fvs.reduce((a, b) => a + b, 0) / fvs.length;
  const band = T.valuation.band;
  const low = mid * (1 - band);
  const high = mid * (1 + band);
  const price = f.price;
  let verdict = 'fair';
  if (price < low * T.valuation.cheap_below_low) verdict = 'cheap';
  else if (price > high * T.valuation.expensive_above_high) verdict = 'expensive';
  const marginOfSafety = ((mid - price) / mid) * 100;

  let confidence = 'medium';
  if (methods.length >= 2 && within25(fvs[0], fvs[1])) confidence = 'high';
  else if (methods.length >= 2) confidence = 'medium';
  else confidence = 'medium';

  const reasons = [];
  for (const m of methods) {
    for (const line of m.reasons || []) {
      if (reasons.length < 2 && !reasons.includes(line)) reasons.push(line);
    }
  }

  const label = verdict[0].toUpperCase() + verdict.slice(1);
  const headline = `${label} · ${formatInrRange(low, high)}`.slice(0, 40);

  return {
    kind: 'valuation',
    state: 'ready',
    verdict,
    tone: toneFor(verdict),
    headline,
    reasons: reasons.slice(0, 2).map((r) => r.slice(0, 60)),
    confidence,
    asOf: f.asOf,
    source: f.source,
    detail: {
      low,
      mid,
      high,
      price,
      marginOfSafety,
      methods: methods.map((m) => ({ method: m.method, fv: m.fv, rough: m.rough })),
      today,
    },
  };
}
