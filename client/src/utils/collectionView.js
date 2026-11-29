/** Shelf helpers. A collection is one story the person chose to keep. */

export const COLLECTION_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'kept', label: 'Story only' },
  { id: 'ideas', label: 'Ideas' },
  { id: 'plan', label: 'Plans' },
];

export function collectionStage(row) {
  if (row?.stage === 'plan' || row?.stage === 'ideas' || row?.stage === 'kept') return row.stage;
  if (Number(row?.planCount) > 0 || row?.planId) return 'plan';
  if (Number(row?.ideaCount) > 0) return 'ideas';
  return 'kept';
}

export function filterCollections(rows, { query = '', stage = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return (rows || []).filter((row) => {
    if (stage && stage !== 'all' && collectionStage(row) !== stage) return false;
    if (!q) return true;
    const hay = `${row.title || ''} ${row.why || ''} ${row.source || ''} ${row.industry || ''} ${row.planLabel || ''}`.toLowerCase();
    return hay.includes(q);
  });
}

export function keptLabel(iso, now = Date.now()) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const days = Math.floor((now - t) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days} days ago`;
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function planLine(done, total) {
  const d = Number(done) || 0;
  const t = Number(total) || 0;
  if (t > 0 && d >= t) return 'Finished';
  if (t > 0 && d > 0) return `${d} of ${t} done`;
  return 'Plan ready';
}

export function progressPercent(done, total) {
  const d = Number(done) || 0;
  const t = Number(total) || 0;
  if (t <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((d / t) * 100)));
}

export function collectionCountLabel(count) {
  const n = Number(count) || 0;
  return n === 1 ? '1 collection' : `${n} collections`;
}
