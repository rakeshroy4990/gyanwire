export function monthKey(date) {
  const value = date instanceof Date ? date : new Date(date);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).format(value);
  return parts.slice(0, 7);
}

export function snapshotFrom(view, date) {
  return {
    month: monthKey(date),
    score: view.score?.total ?? null,
    effective: view.trueBets?.effective ?? null,
    holdings: view.trueBets?.holdings ?? 0,
    coverage: view.coverage?.pct ?? null,
    sectors: Object.fromEntries((view.sectors || []).map((sector) => [sector.id, sector.weight])),
  };
}

export function rememberSnapshot(history, view, date) {
  const next = snapshotFrom(view, date);
  const prior = (history || []).filter((row) => row.month !== next.month);
  const same = (history || []).find((row) => row.month === next.month);
  if (same && JSON.stringify(same) === JSON.stringify(next)) return history;
  return [...prior, next].slice(-24);
}

export function trendDelta(history, view, date) {
  const current = snapshotFrom(view, date);
  const previous = [...(history || [])].reverse().find((row) => row.month < current.month) || null;
  const changes = [];
  if (previous) {
    const ids = new Set([...Object.keys(previous.sectors || {}), ...Object.keys(current.sectors || {})]);
    for (const id of ids) {
      const before = previous.sectors?.[id] || 0;
      const after = current.sectors?.[id] || 0;
      const drift = after - before;
      if (Math.abs(drift) >= 0.02) {
        changes.push({ sector: id, before, after, drift });
      }
    }
    changes.sort((a, b) => Math.abs(b.drift) - Math.abs(a.drift));
  }
  return { current, previous, changes };
}
