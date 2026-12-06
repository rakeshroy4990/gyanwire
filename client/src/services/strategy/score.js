const WEIGHTS = {
  valuation: 25,
  quality: 25,
  growth: 15,
  trend: 15,
  flows: 10,
  news: 10,
};

export function healthScore(pillars) {
  const present = Object.entries(WEIGHTS).filter(([name]) => pillars?.[name] != null && Number.isFinite(pillars[name]));
  if (!present.length) return null;
  const weightSum = present.reduce((sum, [name]) => sum + WEIGHTS[name], 0);
  const total = present.reduce((sum, [name]) => sum + pillars[name] * WEIGHTS[name], 0) / weightSum;
  const points = {};
  for (const [name, weight] of Object.entries(WEIGHTS)) {
    points[name] = pillars[name] == null ? null : (pillars[name] * weight) / weightSum;
  }
  return { total: Math.round(total), points };
}

export function valuationPoints(marginOfSafety, lowConfidence) {
  if (marginOfSafety == null) return null;
  const points = clamp(40 + (marginOfSafety / 0.15) * 30, 0, 100);
  return lowConfidence ? Math.min(points, 60) : points;
}

export function qualityPoints(passed) {
  if (passed == null) return null;
  return passed ? 100 : 20;
}

export function growthPoints(facts) {
  if (!facts) return null;
  const { revisionsUp, revisionsDown, epsCagr } = facts;
  if (revisionsUp == null && revisionsDown == null && epsCagr == null) return null;
  const revision = (revisionsUp || 0) - (revisionsDown || 0);
  const growth = epsCagr == null ? 50 : clamp(50 + epsCagr * 100, 0, 100);
  return clamp(growth + revision * 5, 0, 100);
}

export function trendPoints(state) {
  if (state === 'uptrend') return 80;
  if (state === 'pullback-in-uptrend') return 65;
  if (state === 'range') return 50;
  if (state === 'downtrend') return 25;
  return null;
}

export function flowPoints(score) {
  if (score == null) return null;
  return clamp(50 + score * 20, 0, 100);
}

export function newsPoints(signal) {
  if (signal == null) return null;
  return clamp(50 + signal * 40, 0, 100);
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
