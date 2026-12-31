// Presentation only. Never use these values to calculate a rating or trade action.
import { scoreLabel } from './deepAnalysisScoreLabel.js';

const tones = Object.freeze({good:'positive',mixed:'mixed',caution:'weak',neutral:'unknown'});
export const STATUS_LABELS = Object.freeze({
  positive:'Favourable', mixed:'Needs review', weak:'Concern', critical:'Critical risk',
  info:'Information', forecast:'Projection', unknown:'Insufficient data',
});
const unavailable = new Set(['missing','unsupported','failed','loading','stale']);

export function ratingStatus(score, scale=100) {
  if (score == null || (typeof score !== 'number' && typeof score !== 'string') ||
      String(score).trim()==='') return 'unknown';
  const n=Number(score);
  if (!Number.isFinite(n) || n<0 || n>scale) return 'unknown';
  if (scale===10) return n>=6?'positive':n>=4?'mixed':'weak';
  return scale===100 ? tones[scoreLabel(n).tone] : 'unknown';
}

// Relative standing is separate from the absolute quality score. Use the
// validated common-panel rank, not the (potentially strong) quality score.
export function relativeRankStatus(rank,total) {
  if (!Number.isInteger(rank)||!Number.isInteger(total)||total<4||rank<1||rank>total) return 'unknown';
  const percentile=100*rank/total;
  return percentile<=40?'positive':percentile<=60?'mixed':'weak';
}
export function peerStandingStatus(check) {
  if (!check || check.rankEligible===false || check.provisional || check.hasData===false ||
      unavailable.has(check.status) || ratingStatus(check.score)==='unknown') return 'unknown';
  return relativeRankStatus(check.rankPosition,Number.isInteger(check.peerCount)?check.peerCount+1:null);
}

// Resolve after all data availability overrides. Partial *scored* evidence may
// retain its direction, with a visible provisional label. An unscored row may not.
export function analysisStatus({id,state,score,tone,provisional,comparison,critical=false}={}) {
  if (unavailable.has(state)) return 'unknown';
  if (critical && state==='ready' && !provisional) return 'critical';
  if (state==='partial' && !provisional) return 'unknown';
  if (id==='outlook') return state==='ready'?'forecast':'unknown';
  if (id==='dividend') return state==='ready'?'info':'unknown';
  if (id==='standing' && comparison) return state==='ready'?peerStandingStatus(comparison):comparison.researchComparable?'info':'unknown';
  if (score != null) return ratingStatus(score,id==='growth'?10:100);
  if (state==='ready' || (state==='partial' && provisional)) return tones[tone] || 'unknown';
  return 'unknown';
}
