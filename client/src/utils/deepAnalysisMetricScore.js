/**
 * Scores a scorecard metric only with a formula already used in Deep Analysis.
 * Metrics with no existing formula stay unscored.
 */

function num(value) {
  if (value == null || value === '') return null;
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

function justifiedPbScore(pb, roePct) {
  if (pb == null || pb <= 0 || roePct == null) return null;
  let justified = (roePct / 100 - 0.06) / (0.12 - 0.06);
  justified = Math.max(0.4, justified);
  const ratio = pb / justified;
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
  if (id === 'salesGrowth' || id === 'revenueGrowth') {
    return scoreSalesGrowth(amount, Boolean(fundamentals?.inorganic_ma_flag));
  }
  if (id === 'nim') return amount >= 3 ? 82 : (amount >= 2 ? 54 : 28);
  if (id === 'roa') return amount >= 1 ? 84 : (amount >= 0.7 ? 56 : 28);
  if (id === 'gnpa') return amount <= 3 ? 84 : (amount <= 5 ? 52 : 26);
  if (id === 'interestCover') return interestScore(amount);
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
    return comparisonScores(pb, num(fundamentals.pb_median_5y), num(fundamentals.peer_pb_median));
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
