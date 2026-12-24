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
  if (quantity == null) return null;
  return {
    symbol,
    side,
    sideLabel: sideLabel(side),
    quantity,
    price: numberOf(event.price),
    pnl: side === 'sell' ? numberOf(event.pnl) : null,
    recordedAt: event.recordedAt || '',
  };
}

function numberOf(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
