/** Green adds, amber keeps or reviews, red trims or exits. Words stay on the label. */
export function callTone(call) {
  if (call === 'ADD' || call === 'BUY') return 'is-add';
  if (call === 'TRIM' || call === 'SELL') return 'is-trim';
  if (call === 'EXIT') return 'is-exit';
  if (call === 'REVIEW' || call === 'HOLD' || call === 'CHECK' || call === 'WAIT') return 'is-hold';
  return '';
}

export function confidenceTone(level) {
  if (level === 'high') return 'is-add';
  if (level === 'medium') return 'is-hold';
  return 'is-quiet';
}

export function signedTone(value) {
  if (value == null || !Number.isFinite(value) || value === 0) return '';
  return value > 0 ? 'is-add' : 'is-trim';
}

export function scoreTone(score) {
  if (score == null || !Number.isFinite(score)) return '';
  if (score >= 70) return 'is-add';
  if (score >= 50) return 'is-hold';
  return 'is-trim';
}

export function stanceTone(name) {
  const key = String(name || '').toLowerCase();
  if (key === 'buy' || key === 'outperform') return 'is-add';
  if (key === 'sell' || key === 'underperform') return 'is-trim';
  return 'is-hold';
}
