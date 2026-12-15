import { apiUrl } from './apiBase.js';

async function send(path, options = {}) {
  const res = await fetch(apiUrl(path), {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    const error = new Error(payload.message || 'Request failed.');
    error.status = res.status;
    throw error;
  }
  return payload.data;
}

/** Last calculated dividends for this signed-in user and MCP broker. */
export function fetchPortfolioDividends(broker) {
  return send(`/api/portfolio/dividends?broker=${encodeURIComponent(broker)}`);
}

/** Persist quantity × dividend per share (and the book total) for this broker. */
export function savePortfolioDividends(broker, body) {
  return send(`/api/portfolio/dividends?broker=${encodeURIComponent(broker)}`, {
    method: 'PUT',
    body: JSON.stringify(body || {}),
  });
}
