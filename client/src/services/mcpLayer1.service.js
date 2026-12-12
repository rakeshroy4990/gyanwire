import { apiUrl } from './apiBase.js';

export async function fetchLayer1McpStatus() {
  const res = await fetch(apiUrl('/api/mcp/layer1/status'), {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    throw new Error(payload.message || 'Could not load Layer 1 MCP engine status.');
  }
  return payload.data || { commercialSafe: true, servers: [] };
}
