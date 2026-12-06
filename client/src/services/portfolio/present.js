/** Stats the summary is allowed to show. Available cash is never one of them. */
export function presentStats(stats) {
  if (!stats) return [];
  const lines = [];
  const push = (key, label, value, kind, { hideZero = false } = {}) => {
    if (value == null || !Number.isFinite(Number(value))) return;
    if (hideZero && Number(value) === 0) return;
    lines.push({ key, label, value: Number(value), kind });
  };
  push('totalValue', 'Value', stats.totalValue, 'money', { hideZero: true });
  push('invested', 'Invested', stats.invested, 'money', { hideZero: true });
  push('pnl', 'P&L', stats.pnl, 'money');
  push('pnlPct', 'Return', stats.pnlPct, 'ratio');
  push('dayChange', 'Today', stats.dayChange, 'money');
  if (stats.dayChangePct == null || Math.abs(Number(stats.dayChangePct) * 100) >= 0.005) {
    push('dayChangePct', 'Today %', stats.dayChangePct, 'ratio');
  }
  push('holdings', 'Holdings', stats.holdings, 'count', { hideZero: true });
  push('sectors', 'Sectors', stats.sectors, 'count', { hideZero: true });
  push('xirr', 'XIRR', stats.xirr, 'ratio');
  return lines;
}

/**
 * Margin rows worth opening. Available cash is dropped.
 * A commodity book at zero is hidden, and so is any book whose used and net figures are both empty.
 */
export function visibleMargins(margins) {
  return (margins || []).flatMap((row) => {
    if (!row || typeof row !== 'object') return [];
    const used = Number(row.used);
    const net = Number(row.net);
    const usedOk = Number.isFinite(used) && used > 0;
    const netOk = Number.isFinite(net) && net !== 0;
    if (!usedOk && !netOk) return [];
    const label = row.book === 'equity' ? 'Equity' : row.book === 'commodity' ? 'Commodity' : String(row.book || 'Margin');
    return [{
      book: row.book,
      label,
      used: usedOk ? used : null,
      net: netOk ? net : null,
    }];
  });
}
