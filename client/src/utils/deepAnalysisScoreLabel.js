/** One score-to-label map. Bands reuse the existing 68 / 45 section cuts. */
export function scoreLabel(score) {
  if (score == null || score === '') {
    return { label: 'Not enough data', tone: 'mixed', band: null };
  }
  const value = Number(score);
  if (!Number.isFinite(value)) {
    return { label: 'Not enough data', tone: 'mixed', band: null };
  }
  if (value >= 68) return { label: 'Strong', tone: 'good', band: 'Strong' };
  if (value >= 45) return { label: 'Mixed', tone: 'mixed', band: 'Mixed' };
  return { label: 'Weak', tone: 'caution', band: 'Weak' };
}
