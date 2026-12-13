import { ASSESS_THRESHOLDS as T } from './thresholds.js';

const TONE = {
  cheap: 'good',
  pass: 'good',
  uptrend: 'good',
  fair: 'neutral',
  watch: 'warn',
  sideways: 'warn',
  expensive: 'bad',
  fail: 'bad',
  downtrend: 'bad',
};

export function toneFor(verdict) {
  return TONE[verdict] || 'neutral';
}

export function daysBetween(asOf, today) {
  if (!asOf || !today) return null;
  const a = Date.parse(`${String(asOf).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(today).slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function dropConfidence(level) {
  if (level === 'high') return 'medium';
  if (level === 'medium') return 'low';
  return 'low';
}

export function applyFreshness(assessment, today, kind) {
  if (!assessment || assessment.state !== 'ready') return assessment;
  const limit = kind === 'trend' || kind === 'price'
    ? T.freshness.price_days
    : T.freshness.fundamentals_days;
  const age = daysBetween(assessment.asOf, today);
  if (age == null || age <= limit) return assessment;
  const reasons = [...(assessment.reasons || [])];
  if (reasons.length < 2) reasons.push(`Data is ${age} days old`);
  return {
    ...assessment,
    confidence: dropConfidence(assessment.confidence),
    reasons: reasons.slice(0, 2),
  };
}

export function noteSavedCopy(assessment, saved) {
  if (!saved || !assessment || assessment.state !== 'ready') return assessment;
  return { ...assessment, saved: true };
}

/** Keep the last ready tile when a later call fails. */
export function keepReadyAssessment(previous, next) {
  if (previous?.state === 'ready' && (!next || next.state !== 'ready')) return previous;
  return next;
}

export function errorAssessment(kind, reason, source = 'assess') {
  return {
    kind,
    state: 'error',
    verdict: null,
    tone: 'neutral',
    headline: "Couldn't load",
    reasons: [reason || "Couldn't load data"].slice(0, 2),
    confidence: 'low',
    asOf: null,
    source,
    detail: {},
  };
}

export function loadingAssessment(kind) {
  return {
    kind,
    state: 'loading',
    verdict: null,
    tone: 'neutral',
    headline: 'Loading…',
    reasons: [],
    confidence: 'low',
    asOf: null,
    source: '',
    detail: {},
  };
}

export function formatInrRange(low, high) {
  const fmt = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
  return `${fmt(low)}–${fmt(high)}`;
}
