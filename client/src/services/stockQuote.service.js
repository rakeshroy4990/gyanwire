import { apiUrl } from './apiBase.js';

async function send(path, signal) {
  const res = await fetch(apiUrl(path), {
    credentials: 'include',
    headers: { Accept: 'application/json' },
    signal,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    const error = new Error(payload.message || 'Request failed.');
    error.status = res.status;
    throw error;
  }
  return payload.data;
}

/** Trailing dividend per share, yield and ex-dividend date for one NSE or BSE listing. */
export function fetchDividendQuote(symbol, { signal, exactTrailing = false } = {}) {
  return send(`/api/stocks/quote?symbol=${encodeURIComponent(symbol)}${exactTrailing ? '&exactTrailing=true' : ''}`, signal);
}
