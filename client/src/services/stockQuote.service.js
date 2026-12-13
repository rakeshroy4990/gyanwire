import { apiUrl } from './apiBase.js';

async function send(path) {
  const res = await fetch(apiUrl(path), {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    const error = new Error(payload.message || 'Request failed.');
    error.status = res.status;
    throw error;
  }
  return payload.data;
}

/** Trailing dividend yield and ex-dividend date for one NSE symbol. */
export function fetchDividendQuote(symbol) {
  return send(`/api/stocks/quote?symbol=${encodeURIComponent(symbol)}`);
}
