import { businessTypeFromStock, buildCompanyScorecard, valuationCheck } from './deepAnalysisBusinessType.js';

function scoredMetrics(stock, asOfToday) {
  const businessType = businessTypeFromStock(stock);
  const fundamentals = stock?.fundamentals || null;
  const scores = {};
  for (const row of buildCompanyScorecard({ businessType, fundamentals, asOfToday })) {
    if (row.status !== 'ok' || row.score == null) continue;
    scores[row.id] = row.score;
  }
  const valuation = valuationCheck(businessType, fundamentals, asOfToday);
  if (valuation?.status === 'ok' && valuation.score != null) scores.valuation = valuation.score;
  return { businessType, scores };
}

function sharedMean(left, right) {
  const ids = Object.keys(left).filter((id) => right[id] != null);
  if (!ids.length) return null;
  const leftMean = ids.reduce((sum, id) => sum + left[id], 0) / ids.length;
  const rightMean = ids.reduce((sum, id) => sum + right[id], 0) / ids.length;
  return { leftMean, rightMean, ids };
}

export function rankStanding({ stock, peers = [], asOfToday = null } = {}) {
  const self = scoredMetrics(stock, asOfToday);
  const symbol = String(stock?.symbol || '').toUpperCase();
  const comparable = [];
  for (const peer of peers || []) {
    const peerSymbol = String(peer?.symbol || '').toUpperCase();
    if (peerSymbol && symbol && peerSymbol === symbol) continue;
    const other = scoredMetrics(peer, asOfToday);
    if (other.businessType !== self.businessType) continue;
    const shared = sharedMean(self.scores, other.scores);
    if (!shared) continue;
    comparable.push(shared);
  }
  if (comparable.length < 3) {
    return {
      score: null,
      peerCount: comparable.length,
      businessType: self.businessType,
      statusLabel: 'No rank — fewer than 3 same-type peers',
    };
  }
  if (!Object.keys(self.scores).length) {
    return {
      score: null,
      peerCount: comparable.length,
      businessType: self.businessType,
      statusLabel: 'No rank — same metrics are not scored',
    };
  }
  const beaten = comparable.filter((row) => row.leftMean > row.rightMean).length;
  const percentile = Math.round((beaten / comparable.length) * 100);
  const score = Math.min(99, Math.max(1, percentile || 1));
  return {
    score,
    peerCount: comparable.length,
    businessType: self.businessType,
    statusLabel: `Ranks ahead of ${beaten} of ${comparable.length} same-type peers on the same metrics`,
  };
}
