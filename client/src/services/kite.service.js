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

export function fetchKiteStatus() {
  return send('/api/integrations/kite/status');
}

export function connectKite() {
  return send('/api/integrations/kite/connect', { method: 'POST', body: '{}' });
}

export function fetchKiteSaved() {
  return send('/api/integrations/kite/data');
}

export function disconnectKite() {
  return send('/api/integrations/kite/disconnect', { method: 'POST', body: '{}' });
}

export function fetchKiteHistory(symbol) {
  const path = symbol
    ? `/api/integrations/kite/history/${encodeURIComponent(symbol)}`
    : '/api/integrations/kite/history';
  return send(path);
}
