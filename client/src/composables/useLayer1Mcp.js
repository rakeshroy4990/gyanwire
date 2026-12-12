import { ref } from 'vue';
import { fetchLayer1McpStatus } from '../services/mcpLayer1.service.js';

export function useLayer1Mcp() {
  const servers = ref([]);
  const loading = ref(false);
  const error = ref('');

  async function load() {
    loading.value = true;
    error.value = '';
    try {
      const data = await fetchLayer1McpStatus();
      servers.value = Array.isArray(data?.servers) ? data.servers : [];
    } catch (err) {
      error.value = err?.message || 'Could not load Layer 1 intelligence status.';
    } finally {
      loading.value = false;
    }
  }

  return { servers, loading, error, load };
}
