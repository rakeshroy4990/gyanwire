/** Normalize saved buy and sell rows for the History pages. Newest first. */
export function historyRows(events) {
  return (events || [])
    .map(asRow)
    .filter(Boolean)
    .sort((left, right) => String(right.recordedAt).localeCompare(String(left.recordedAt)));
}

export function sideLabel(side) {
  if (side === 'sell') return 'Sold';
  if (side === 'buy') return 'Bought';
  return '';
}

function asRow(event) {
  const symbol = String(event?.symbol || '').trim().toUpperCase();
  const side = String(event?.side || '').trim().toLowerCase();
  if (!symbol || (side !== 'buy' && side !== 'sell')) return null;
  const quantity = numberOf(event.quantity);
  if (quantity == null || quantity <= 0) return null;
  return {
    symbol,
    side,
    sideLabel: sideLabel(side),
    quantity,
    price: numberOf(event.price),
    priceBasis: event.priceBasis || "unknown",
    pnl: side === 'sell' ? numberOf(event.pnl) : null,
    recordedAt: event.recordedAt || '',
  };
}

function numberOf(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Totals cover only recorded events, never a tax statement or full broker history. */
export function historyCoverage(rows = []) {
  const buys = rows.filter(row => row.side === 'buy');
  const sells = rows.filter(row => row.side === 'sell');
  const known = sells.filter(row => row.pnl != null);
  return { buys: buys.length, sells: sells.length, knownPnl: known.length,
    realizedPnl: known.length ? known.reduce((sum,row) => sum+row.pnl,0) : null,
    missingPrice: rows.filter(row => row.price == null).length };
}
