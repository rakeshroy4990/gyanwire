export function percent(value, digits = 0) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return `${(Number(value) * 100).toFixed(digits)}%`;
}

export function points(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const amount = Number(value) * 100;
  const sign = amount > 0.049 ? '+' : '';
  const body = Math.abs(amount) >= 10
    ? String(Math.round(amount))
    : (Math.round(amount * 10) / 10).toFixed(1);
  return `${sign}${body} pp`;
}

export function countLabel(value, digits = 1) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toFixed(digits);
}
