import { apiUrl } from './apiBase.js';

async function send(path) {
  const res = await fetch(apiUrl(path), {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    const error = new Error(payload.message || 'Request failed.');
    error.status = res.status;
    error.code = payload.errorCode;
    throw error;
  }
  return payload.data;
}

export function fetchStockInsight(symbol) {
  return send(`/api/stocks/${encodeURIComponent(symbol)}/insight`);
}

/** Latest close when the insight payload has no price. */
export async function fetchLastClose(symbol) {
  const params = new URLSearchParams({ symbol, days: '5' });
  const data = await send(`/api/stocks/chart?${params}`);
  const bars = data?.bars;
  if (!Array.isArray(bars) || !bars.length) return null;
  const last = bars[bars.length - 1];
  const value = Number(last?.close);
  if (!Number.isFinite(value) || value <= 0) return null;
  const asOf = last?.date == null ? null : String(last.date).trim() || null;
  return { value, asOf };
}
