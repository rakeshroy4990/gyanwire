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

export function listIdeaCollections() {
  return send('/api/idea-collections');
}

export function createIdeaCollection(body) {
  return send('/api/idea-collections', { method: 'POST', body: JSON.stringify(body || {}) });
}

export function fetchIdeaCollection(id) {
  return send(`/api/idea-collections/${encodeURIComponent(id)}`);
}

export function deleteIdeaCollection(id) {
  return send(`/api/idea-collections/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
