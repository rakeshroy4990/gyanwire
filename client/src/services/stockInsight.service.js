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
