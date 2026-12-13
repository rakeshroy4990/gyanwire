import { ref } from 'vue';
import { fetchLastClose, fetchStockInsight } from '../services/stockInsight.service.js';
import { normalizeInsight } from '../services/portfolio/spread/stockInsight.js';

const sessionCache = new Map();

/**
 * Loads stock insight for the spread detail view.
 * Session Map cache + request-id guard so a slower A response cannot overwrite B.
 */
export function useStockInsight() {
  const insight = ref(null);
  const loading = ref(false);
  const error = ref('');
  let requestId = 0;

  async function load(symbol) {
    const ticker = String(symbol || '').trim().toUpperCase();
    const id = ++requestId;
    error.value = '';
    if (!ticker) {
      insight.value = null;
      return;
    }
    if (sessionCache.has(ticker)) {
      insight.value = sessionCache.get(ticker);
      loading.value = false;
      return;
    }
    loading.value = true;
    insight.value = null;
    try {
      const raw = await fetchStockInsight(ticker);
      if (id !== requestId) return;
      let normalized = normalizeInsight(raw, ticker);
      if (normalized.price?.value == null) {
        try {
          const quote = await fetchLastClose(ticker);
          if (id !== requestId) return;
          if (quote) normalized = { ...normalized, price: quote };
        } catch {
          // The detail still opens; the price line says it is not on file.
        }
      }
      sessionCache.set(ticker, normalized);
      insight.value = normalized;
    } catch {
      if (id !== requestId) return;
      error.value = 'Could not load details. Try again.';
      insight.value = null;
    } finally {
      if (id === requestId) loading.value = false;
    }
  }

  /** Test helper: simulate overlapping loads. */
  function _setRequestIdForTest(value) {
    requestId = value;
  }

  function _cacheForTest(symbol, value) {
    sessionCache.set(String(symbol).toUpperCase(), value);
  }

  function _clearCacheForTest() {
    sessionCache.clear();
  }

  return {
    insight,
    loading,
    error,
    load,
    _setRequestIdForTest,
    _cacheForTest,
    _clearCacheForTest,
  };
}

/** Pure stale-response rule used by unit tests. */
export function shouldApplyResponse(activeId, responseId) {
  return activeId === responseId;
}
