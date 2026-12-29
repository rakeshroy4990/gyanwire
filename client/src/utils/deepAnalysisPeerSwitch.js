import { EQUITY_DELIVERY } from '../services/strategy/taxRates.js';
import { isLongTermLot } from './deepAnalysisTax.js';

// Explicit, conservative screening policy; not a backtested return forecast.
export const PEER_SWITCH_POLICY = Object.freeze({
  minQualityGap: 10,
  minPeerScore: 70,
  minSharedMetrics: 3,
  reviewSlicePct: 20,
  estimatedChargesPct: 0.5,
});

const money = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const sameValuation = (a, b) => a && b && a.label === b.label && a.observation === b.observation;

export function peerSwitchDecision(ranked) {
  const policy = PEER_SWITCH_POLICY;
  const current = ranked.comparisonRows?.[0];
  const peers = (ranked.comparisonRows || []).slice(1).filter(row => row.peerScore != null && !row.relatedPeer);
  const best = peers[0];
  const bestSymbols = best ? peers.filter(row => row.peerScore === best.peerScore).map(row => row.symbol) : [];
  const base = { switchPct: 0, bestSymbol: best?.symbol ?? null, bestSymbols, gap: best?.gap ?? null, policy };
  if (ranked.score == null || ranked.sharedPanelSize < policy.minSharedMetrics) {
    return { ...base, action: 'Insufficient evidence', reason: 'Need three peers on at least three shared business metrics before judging a switch.' };
  }
  if (best.gap <= 0) {
    return { ...base, action: 'Keep current stock', reason: 'No compared peer has a higher business-quality score. Ranking alone does not establish the best investment price.' };
  }
  if (best.gap < policy.minQualityGap) {
    return { ...base, action: 'No peer-driven switch', reason: `The leading peer score is only ${best.gap} points higher (switch-review threshold: ${policy.minQualityGap}). The difference does not justify rotation on this evidence alone.` };
  }
  if (best.peerScore < policy.minPeerScore) {
    return { ...base, action: 'No peer-driven switch', reason: `Even the leading peer scores below the minimum review quality of ${policy.minPeerScore}/100. A relative improvement alone is not enough.` };
  }
  const materiallyBetter = peers.filter(row => row.gap >= policy.minQualityGap && row.peerScore >= policy.minPeerScore);
  const priced = materiallyBetter.filter(row => sameValuation(current.valuation, row.valuation));
  const candidate = priced.find(row => row.valuation.value <= current.valuation.value);
  if (!candidate) return {
    ...base,
    action: priced.length === materiallyBetter.length ? 'Keep — better quality costs more' : 'Review valuation before switching',
    reason: priced.length === materiallyBetter.length
      ? 'All materially stronger peers trade at a higher comparable multiple. A premium is not proof of superior future returns.'
      : 'A materially stronger peer exists, but comparable same-date valuation is missing for at least one candidate. Do not rotate on quality alone.',
  };
  return {
    ...base, action: 'Consider a partial switch', candidateSymbol: candidate.symbol, candidateGap: candidate.gap,
    switchPct: policy.reviewSlicePct,
    reason: `${candidate.symbol} has a material quality lead and no higher same-date ${candidate.valuation.label}. Review its outlook, risks and portfolio concentration before rotating; the percentage is an illustrative maximum, not an order.`,
  };
}

// Model the cost of a hypothetical rotation, not a prediction of peer return.
// Unknown lots or sellable quantity must not produce an invented amount/net.
export function peerSwitchScenario(decision, {
  quantity, sellableQty, price, lots = [], asOf, blocked = false,
  realizedLongTermGainInr = null,
} = {}) {
  if (!decision?.switchPct || blocked) return null;
  const held = money(quantity), sellable = money(sellableQty), execution = money(price);
  if (!(held > 0) || sellable == null || !(execution > 0)) return null;
  const shares = Math.max(0, Math.min(Math.floor(held * decision.switchPct / 100), Math.floor(sellable)));
  if (!shares) return null;
  const gross = shares * execution;
  const charges = gross * decision.policy.estimatedChargesPct / 100;
  let left = shares, shortGain = 0, longGain = 0;
  const ordered = [...lots].sort((a, b) => String(a.acquiredOn).localeCompare(String(b.acquiredOn)));
  for (const lot of ordered) {
    if (left <= 0) break;
    const lotQty = money(lot.quantity), basis = money(lot.price);
    if (!(lotQty > 0) || basis == null || basis < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(lot.acquiredOn || '') || lot.acquiredOn > asOf) break;
    const consumed = Math.min(left, lotQty);
    const gain = (execution - basis) * consumed;
    if (isLongTermLot(lot.acquiredOn, asOf, EQUITY_DELIVERY)) longGain += gain;
    else shortGain += gain;
    left -= consumed;
  }
  const realized = money(realizedLongTermGainInr);
  // If yearly gains are unknown, reserve tax assuming no unused exemption.
  const exemption = realized == null ? 0 : Math.max(0, EQUITY_DELIVERY.ltcgExemptionInr - Math.max(0, realized));
  const tax = left > 0 || !asOf ? null : (Math.max(0, shortGain) * EQUITY_DELIVERY.stcgRate
    + Math.max(0, longGain - exemption) * EQUITY_DELIVERY.ltcgRate) * (1 + EQUITY_DELIVERY.cessRate);
  const net = tax == null ? null : Math.max(0, gross - charges - tax);
  return {
    shares, gross, charges, tax, net, assumedNoExemption: realized == null,
    hurdlePct: net > 0 ? (gross / net - 1) * 100 : null,
  };
}
