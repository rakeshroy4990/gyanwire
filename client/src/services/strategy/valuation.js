const PRIORS = { street: 0.3, multiples: 0.4, expectations: 0.3 };

/** Dated targets inside the window. A lone mean is not a street result. */
export function streetValue(targets, asOf, windowDays = 180) {
  const fresh = (targets || []).filter((row) => {
    const age = ageDays(row?.date, asOf);
    return row?.price > 0 && age != null && age >= 0 && age <= windowDays;
  });
  if (fresh.length < 5) return null;
  const prices = fresh.map((row) => row.price).sort((a, b) => a - b);
  const p25 = quantile(prices, 0.25);
  const p75 = quantile(prices, 0.75);
  const iqr = p75 - p25;
  const kept = fresh.filter((row) => row.price >= p25 - 1.5 * iqr && row.price <= p75 + 1.5 * iqr);
  if (kept.length < 5) return null;
  const weighted = kept.map((row) => ({
    value: row.price,
    weight: Math.max(0, 1 - ageDays(row.date, asOf) / windowDays),
  })).filter((row) => row.weight > 0);
  if (weighted.length < 5) return null;
  const low = weightedQuantile(weighted, 0.25);
  const base = weightedQuantile(weighted, 0.5);
  const high = weightedQuantile(weighted, 0.75);
  if (!(base > 0)) return null;
  const dispersion = (high - low) / base;
  const reliability = clamp(1 - dispersion, 0.2, 1);
  return { low, base, high, reliability, dispersion };
}

export function multiplesValue(facts) {
  if (!facts) return null;
  if (isBank(facts.sector) || facts.statement === 'bank') return bankMultiple(facts);
  const { fwdEps, ownMedianPe, sectorMedianPe, ownPeP25, ownPeP75 } = facts;
  if (!(fwdEps > 0) || !(ownMedianPe > 0) || !(sectorMedianPe > 0)) return null;
  const blend = 0.7 * ownMedianPe + 0.3 * sectorMedianPe;
  const base = fwdEps * blend;
  const low = ownPeP25 > 0 ? fwdEps * ownPeP25 : base;
  const high = ownPeP75 > 0 ? fwdEps * ownPeP75 : base;
  return { low, base, high, reliability: 0.7 };
}

export function expectationsValue(facts, price) {
  if (!facts) return null;
  if (isBank(facts.sector) || facts.statement === 'bank') {
    const { roe, payout, coe, forwardBook } = facts;
    if (roe == null || payout == null || coe == null || !(forwardBook > 0)) return null;
    const g = roe * (1 - payout);
    if (!(coe > g)) return null;
    const base = forwardBook * ((roe - g) / (coe - g));
    return { low: base * 0.85, base, high: base * 1.15, reliability: 0.6, expectationsGap: null };
  }
  const { eps, coe, realisticGrowth } = facts;
  if (!(eps > 0) || coe == null || realisticGrowth == null || !(price > 0)) return null;
  if (!(coe > realisticGrowth + 0.02)) return null;
  const implied = ((coe * price) - eps) / (price + eps);
  const at = (growth) => (eps * (1 + growth)) / (coe - growth);
  return {
    low: at(realisticGrowth - 0.02),
    base: at(realisticGrowth),
    high: at(realisticGrowth + 0.02),
    reliability: 0.6,
    expectationsGap: implied - realisticGrowth,
  };
}

export function triangulate({ targets, fundamentals, price, asOf, windowDays = 180, disagree = 0.35 } = {}) {
  if (!(price > 0)) return null;
  const found = [
    ['street', streetValue(targets, asOf, windowDays)],
    ['multiples', multiplesValue(fundamentals)],
    ['expectations', expectationsValue(fundamentals, price)],
  ].filter(([, value]) => value && value.reliability != null);
  if (!found.length) return null;
  const weighted = found.map(([name, value]) => ({
    name,
    ...value,
    weight: PRIORS[name] * value.reliability,
  }));
  const weightSum = weighted.reduce((sum, row) => sum + row.weight, 0);
  if (!(weightSum > 0)) return null;
  const base = weighted.reduce((sum, row) => sum + row.base * row.weight, 0) / weightSum;
  const bases = weighted.map((row) => row.base);
  const span = Math.max(...bases) - Math.min(...bases);
  const scale = Math.min(...bases.map((value) => Math.abs(value)));
  const lowConfidence = weighted.length >= 2 && scale > 0 && span / scale > disagree;
  const halfRange = weighted.reduce((sum, row) => sum + ((row.high - row.low) / 2) * row.weight, 0) / weightSum;
  const uncertainty = halfRange + (weighted.length >= 2 ? span / 2 : 0);
  return {
    low: base - uncertainty,
    base,
    high: base + uncertainty,
    marginOfSafety: (base - price) / price,
    lowConfidence,
    dispersion: weighted.find((row) => row.name === 'street')?.dispersion ?? null,
    methods: weighted.map((row) => ({ name: row.name, low: row.low, base: row.base, high: row.high })),
    expectationsGap: weighted.find((row) => row.expectationsGap != null)?.expectationsGap ?? null,
  };
}

function bankMultiple(facts) {
  const { roe, g, coe, forwardBook } = facts;
  if (roe == null || g == null || coe == null || !(forwardBook > 0) || !(coe > g) || !(roe > g)) return null;
  const pb = (rateRoe, rateCoe) => {
    if (!(rateCoe > g) || !(rateRoe > g)) return null;
    return forwardBook * ((rateRoe - g) / (rateCoe - g));
  };
  const base = pb(roe, coe);
  const low = pb(roe - 0.015, coe + 0.005);
  const high = pb(roe + 0.015, coe - 0.005);
  if (base == null || low == null || high == null) return null;
  return { low, base, high, reliability: 0.7 };
}

export function isBank(sector) {
  return /bank|nbfc|non-banking|housing finance/i.test(String(sector || ''));
}

function quantile(sorted, p) {
  const index = (sorted.length - 1) * p;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  if (low === high) return sorted[low];
  return sorted[low] * (high - index) + sorted[high] * (index - low);
}

function weightedQuantile(points, p) {
  const sorted = [...points].sort((a, b) => a.value - b.value);
  const total = sorted.reduce((sum, row) => sum + row.weight, 0);
  let acc = 0;
  for (const row of sorted) {
    acc += row.weight;
    if (acc / total >= p) return row.value;
  }
  return sorted[sorted.length - 1].value;
}

function ageDays(date, asOf) {
  const then = new Date(date);
  const now = new Date(asOf);
  if (Number.isNaN(then.getTime()) || Number.isNaN(now.getTime())) return null;
  return Math.round((now.getTime() - then.getTime()) / 86400000);
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
