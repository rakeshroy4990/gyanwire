const REFUSAL = 'name not sent';

export function toPosition(holding, extras = {}) {
  const quantity = numberOf(holding?.quantity);
  const price = numberOf(holding?.price);
  const averagePrice = numberOf(holding?.averagePrice ?? holding?.average);
  const pnl = numberOf(holding?.pnl);
  const value = numberOf(holding?.value) ?? (quantity != null && price != null ? quantity * price : null);
  const basis = averagePrice != null && quantity != null ? averagePrice * quantity : null;
  return {
    symbol: text(holding?.symbol),
    name: displayName(holding, extras.brief, extras.instrumentName),
    exchange: text(holding?.exchange),
    sector: text(extras.brief?.sector),
    quantity,
    averagePrice,
    price,
    dayChangePct: numberOf(holding?.dayChangePct ?? holding?.change),
    value,
    pnl,
    pnlPct: pnl != null && basis ? pnl / basis : numberOf(holding?.pnlPct),
  };
}

export function toBook({ brokerId, asOf, holdings, briefs = {}, instruments = {} }) {
  const positions = (holdings || []).map((holding) => toPosition(holding, {
    brief: briefs[holding?.symbol],
    instrumentName: instruments[holding?.symbol],
  }));
  const portfolioValue = positions.reduce((sum, position) => (
    position.value != null ? sum + position.value : sum
  ), 0);
  return {
    brokerId,
    asOf: asOf || '',
    portfolioValue,
    positions,
  };
}

export function displayName(holding, brief, instrumentName) {
  const candidates = [holding?.name, brief?.name, instrumentName, holding?.symbol];
  for (const candidate of candidates) {
    const value = text(candidate);
    if (value && value.toLowerCase() !== REFUSAL) return value;
  }
  return '';
}

function text(value) {
  return value == null ? '' : String(value).trim();
}

function numberOf(value) {
  if (value == null || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}
