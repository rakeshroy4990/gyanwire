/**
 * Scores company metrics using the Deep Analysis research rubric.
 * Metrics without a rubric stay unscored.
 */

function num(value) {
  if (value == null || (typeof value === 'string' && value.trim() === '')) return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

function interestScore(value) {
  if (value == null) return null;
  if (value >= 3) return 86;
  if (value >= 2) return 58;
  return 28;
}

function cfoScore(cfoToPat, pat) {
  if (pat == null) return null;
  if (pat <= 0) return 22;
  if (cfoToPat == null) return null;
  if (cfoToPat >= 0.8) return 84;
  if (cfoToPat >= 0.5) return 56;
  return 30;
}

function rawPbScore(pb) {
  if (pb == null || pb <= 0) return null;
  if (pb <= 1.5) return 82;
  if (pb <= 2.2) return 64;
  if (pb <= 2.8) return 44;
  return 26;
}

function medianCompareScore(value, median) {
  if (value == null || median == null || !(value > 0) || !(median > 0)) return null;
  const ratio = value / median;
  if (ratio <= 0.9) return 86;
  if (ratio <= 1.15) return 68;
  if (ratio <= 1.4) return 46;
  return 28;
}

function comparisonScores(value, ownMedian, peerMedian) {
  const parts = [];
  const own = medianCompareScore(value, ownMedian);
  const peer = medianCompareScore(value, peerMedian);
  if (own != null) parts.push(own);
  if (peer != null) parts.push(peer);
  return avgScore(parts);
}

export function bankPbModelReference(fundamentals) {
  const roePct = num(fundamentals?.roe_pct);
  const book = fundamentals?.metricEvidence?.book_value_per_share;
  const roe = fundamentals?.metricEvidence?.roe_pct;
  if (!fundamentals?.pb_price_session || !book?.period || book.period !== roe?.period || roePct == null) return null;
  // Existing Gyanwire P/B model assumes 12% cost of equity and 6% long-run growth.
  return Math.max(0.4, (roePct / 100 - 0.06) / (0.12 - 0.06));
}

function justifiedPbScore(pb, reference) {
  if (pb == null || pb <= 0 || reference == null) return null;
  const ratio = pb / reference;
  if (ratio <= 1) return 88;
  if (ratio <= 1.3) return 70;
  if (ratio <= 1.8) return 48;
  return 28;
}

function avgScore(parts) {
  if (!parts.length) return null;
  return Math.round(parts.reduce((sum, n) => sum + n, 0) / parts.length);
}

function isLossMaker(fundamentals) {
  const pe = num(fundamentals?.pe);
  const eps = num(fundamentals?.eps_ttm);
  const income = num(fundamentals?.net_income);
  return (pe != null && pe <= 0) || (eps != null && eps <= 0) || (income != null && income <= 0);
}

export function scoreSalesGrowth(yoy, mergerJump) {
  const value = num(yoy);
  if (value == null) return null;
  return clamp(Math.round(35 + value * 2.1 - (mergerJump ? 12 : 0)), 10, 96);
}

export function scoreCompanyMetric(id, value, fundamentals = null) {
  const amount = num(value);
  if (amount == null && id !== 'cashConversion' && id !== 'cashFlow') return null;
  if (['salesGrowth', 'revenueGrowth', 'ccGrowth', 'aumGrowth', 'premiumGrowth'].includes(id)) {
    return scoreSalesGrowth(amount, Boolean(fundamentals?.inorganic_ma_flag));
  }
  // Percent-point bands are transparent research heuristics, not backtested
  // forecasts. Use only the actual named profitability ratio, never an alias
  // for a different business metric (e.g. operating margin is not EBITDA).
  if (['operatingMargin', 'ebitMargin', 'ebitdaMargin'].includes(id)) {
    return amount >= 20 ? 85 : amount >= 12 ? 68 : amount >= 5 ? 50 : amount > 0 ? 35 : 20;
  }
  if (['roe', 'roce'].includes(id)) {
    return amount >= 20 ? 86 : amount >= 15 ? 72 : amount >= 10 ? 55 : amount >= 5 ? 40 : 25;
  }
  if (id === 'nii') return scoreSalesGrowth(amount, false);
  if (id === 'nim') return amount >= 3 ? 82 : (amount >= 2 ? 54 : 28);
  if (id === 'roa') return amount >= 1 ? 84 : (amount >= 0.7 ? 56 : 28);
  if (id === 'gnpa') return amount <= 3 ? 84 : (amount <= 5 ? 52 : 26);
  // Percentages use percentage points. These bands are a research heuristic,
  // including for CET1, which is not a test of bank-specific regulatory compliance.
  if (id === 'costToIncome' && amount >= 0) return amount <= 45 ? 84 : (amount <= 55 ? 60 : 32);
  if (id === 'nnpa' && amount >= 0 && amount <= 100) return amount <= 0.5 ? 84 : (amount <= 1.5 ? 55 : 27);
  if (id === 'cet1') return amount >= 14 ? 86 : (amount >= 11 ? 65 : (amount >= 8 ? 46 : 25));
  if (id === 'casa' && amount >= 0 && amount <= 100) return amount >= 40 ? 84 : (amount >= 30 ? 60 : 34);
  if (id === 'interestCover') return interestScore(amount);
  // Sector-specific ratios that were previously displayed as reported but
  // unscored. These are transparent research bands, not regulatory tests or
  // return forecasts. Percent fields use percentage points; ratio fields use
  // the provider's reported multiple.
  if (id === 'creditCost') {
    if (amount < 0) return null;
    return amount <= 1 ? 84 : amount <= 2 ? 64 : amount <= 3 ? 42 : 24;
  }
  if (id === 'capitalRatio') {
    if (amount < 0) return null;
    return amount >= 18 ? 86 : amount >= 15 ? 72 : amount >= 12 ? 54 : amount >= 9 ? 36 : 22;
  }
  if (id === 'vnbMargin') {
    return amount >= 30 ? 86 : amount >= 25 ? 74 : amount >= 15 ? 56 : amount >= 8 ? 38 : 24;
  }
  if (id === 'persistency') {
    if (amount < 0 || amount > 100) return null;
    return amount >= 90 ? 86 : amount >= 80 ? 70 : amount >= 70 ? 52 : amount >= 60 ? 34 : 20;
  }
  if (id === 'solvency') {
    if (amount <= 0) return null;
    return amount >= 2 ? 86 : amount >= 1.7 ? 72 : amount >= 1.5 ? 56 : amount >= 1.25 ? 38 : 22;
  }
  if (id === 'receivableDays') {
    if (amount < 0) return null;
    return amount <= 45 ? 82 : amount <= 75 ? 66 : amount <= 120 ? 46 : 26;
  }
  if (id === 'occupancy') {
    if (amount < 0 || amount > 100) return null;
    return amount >= 90 ? 84 : amount >= 80 ? 68 : amount >= 65 ? 50 : amount >= 50 ? 34 : 22;
  }
  if (id === 'attrition') {
    if (amount < 0 || amount > 100) return null;
    return amount <= 8 ? 84 : amount <= 12 ? 68 : amount <= 18 ? 48 : amount <= 25 ? 30 : 18;
  }
  if (id === 'clientConcentration') {
    if (amount < 0 || amount > 100) return null;
    return amount <= 10 ? 84 : amount <= 20 ? 70 : amount <= 35 ? 52 : amount <= 50 ? 34 : 18;
  }
  if (id === 'leaseAdjustedDebt') {
    if (amount < 0) return null;
    return amount <= 0.5 ? 82 : amount <= 1 ? 66 : amount <= 2 ? 46 : 26;
  }
  if (id === 'debtEquity') {
    return amount <= 0.2 ? 90 : (amount <= 0.6 ? 78 : (amount <= 1.2 ? 58 : 30));
  }
  if (id === 'workingCapitalDays') return amount <= 90 ? 70 : 48;
  if (id === 'cashConversion' || id === 'cashFlow') {
    return cfoScore(num(fundamentals?.cfo_to_pat) ?? amount, num(fundamentals?.net_income));
  }
  return null;
}

export function scoreValuationForType(businessType, fundamentals) {
  if (!fundamentals || !String(fundamentals.source || '').trim()) return null;
  if (businessType === 'unknown' || businessType === 'fund_or_trust') return null;
  const pb = num(fundamentals.pb);
  const pe = num(fundamentals.pe);
  const pev = num(fundamentals.pev ?? fundamentals.p_ev ?? fundamentals.price_to_ev);
  if (businessType === 'bank' || businessType === 'nbfc') {
    return comparisonScores(pb, num(fundamentals.pb_median_5y), num(fundamentals.peer_pb_median))
      ?? justifiedPbScore(pb, bankPbModelReference(fundamentals));
  }
  if (businessType === 'insurer') {
    return comparisonScores(
      pev,
      num(fundamentals.pev_median_5y ?? fundamentals.p_ev_median_5y),
      num(fundamentals.peer_pev_median),
    );
  }
  const parts = [];
  if (!isLossMaker(fundamentals)) {
    const pePart = comparisonScores(pe, num(fundamentals.pe_median_5y), num(fundamentals.peer_pe_median));
    if (pePart != null) parts.push(pePart);
  }
  const pbPart = comparisonScores(pb, num(fundamentals.pb_median_5y), num(fundamentals.peer_pb_median));
  if (pbPart != null) parts.push(pbPart);
  return avgScore(parts);
}
