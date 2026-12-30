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

export function fetchTickertapeSaved() {
  return send('/api/integrations/tickertape/data');
}

export function fetchHoldingBrief(symbols, { cachedOnly = false, selection = null, signal } = {}) {
  if (selection?.exchange === 'BSE' && symbols.length === 1) {
    const query = new URLSearchParams({ symbol: symbols[0] });
    if (selection.listingId != null) query.set('listingId', selection.listingId);
    if (selection.isin) query.set('isin', selection.isin);
    return send('/api/integrations/tickertape/brief/listing?' + query, { signal });
  }
  return send('/api/integrations/tickertape/brief', {
    signal,
    method: 'POST',
    body: JSON.stringify(cachedOnly ? { symbols, cachedOnly } : { symbols }),
  });
}

export function disconnectTickertape() {
  return send('/api/integrations/tickertape/disconnect', { method: 'POST', body: '{}' });
}

export function fetchTickertapeHistory(symbol) {
  const path = symbol
    ? `/api/integrations/tickertape/history/${encodeURIComponent(symbol)}`
    : '/api/integrations/tickertape/history';
  return send(path);
}
