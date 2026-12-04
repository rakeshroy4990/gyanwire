import { apiUrl } from './apiBase.js';

async function send(path, options = {}) {
  const res = await fetch(apiUrl(path), {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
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

export function fetchTickertapeStatus() {
  return send('/api/integrations/tickertape/status');
}

export function connectTickertape() {
  return send('/api/integrations/tickertape/connect', { method: 'POST', body: '{}' });
}

export function fetchTickertapeData(symbol) {
  const ticker = String(symbol || '').trim();
  const query = ticker ? `?symbol=${encodeURIComponent(ticker)}` : '';
  return send(`/api/integrations/tickertape/data${query}`);
}

export function disconnectTickertape() {
  return send('/api/integrations/tickertape/disconnect', { method: 'POST', body: '{}' });
}
