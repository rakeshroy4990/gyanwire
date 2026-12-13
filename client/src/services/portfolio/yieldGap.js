function bareSymbol(value) {
  return String(value || '').trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
}

function daysBefore(iso, days) {
  const start = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(start)) return '';
  return new Date(start - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Why a holding is left out of the yearly dividend total. */
export function missingYieldWhy(row, lastDividend, today = '') {
  const symbol = bareSymbol(row?.symbol);
  const date = String(lastDividend?.date || '');
  const amount = Number(lastDividend?.amount);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10);
  if (symbol && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(amount) && amount > 0) {
    return { symbol, date, amount, stale: date < daysBefore(day, 365) };
  }
  return { symbol, date: '', amount: null, stale: false };
}
