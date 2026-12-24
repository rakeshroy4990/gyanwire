import { ref } from 'vue';
import { fetchKiteHistory } from '../services/kite.service.js';
import { fetchTickertapeHistory } from '../services/tickertape.service.js';
import { historyRows } from '../utils/shareHistory.js';

export function useShareHistory() {
  const events = ref([]);
  const loading = ref(false);
  const error = ref('');
  let requestId = 0;

  async function load(broker, symbol) {
    const id = ++requestId;
    loading.value = true;
    error.value = '';
    events.value = [];
    try {
      const data = broker === 'kite'
        ? await fetchKiteHistory(symbol)
        : await fetchTickertapeHistory(symbol);
      if (id !== requestId) return;
      events.value = historyRows(data?.events || []);
    } catch (err) {
      if (id !== requestId) return;
      events.value = [];
      error.value = err.message || 'Could not load share history.';
    } finally {
      if (id === requestId) loading.value = false;
    }
  }

  return { events, loading, error, load };
}
