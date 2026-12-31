import { ref, watch, unref } from 'vue';
import { overallRatingFromStock } from '../utils/deepAnalysisPlan.js';
import { fetchGyanwireRecommendations } from '../services/analytics.service.js';

const symbolOf = value => String(value || '').trim().toUpperCase().replace(/\.(NS|BO)$/i, '');

/** Highest saved Gyanwire recommendation ratings, with provenance checked. */
export function bestGyanwireRecommendations(result, held = [], count = Infinity) {
  const excluded = new Set(held.map(symbolOf));
  const seen = new Set();
  return (Array.isArray(result?.results) ? result.results : [])
    .filter(row => {
      const symbol = symbolOf(row?.symbol);
      const rating = Number(row?.overallRating);
      const evidence = row?.ratingEvidence;
      return symbol && !excluded.has(symbol)
        && Number.isInteger(rating) && rating > 70 && rating <= 100
        && evidence?.provenance?.origin === 'VERIFIED_MARKET'
        && Boolean(evidence?.marketSession?.asOf)
        && symbolOf(evidence?.symbol) === symbol;
    })
    .filter(row => {
      const symbol = symbolOf(row.symbol);
      if (seen.has(symbol)) return false;
      seen.add(symbol);
      return true;
    })
    .sort((a, b) => Number(b.overallRating) - Number(a.overallRating))
    .slice(0, count);
}

/** Only the verified Deep Analysis recommendation response can qualify a stock. */
export function ratedCandidates(result, held = [], count = Infinity) {
  const excluded = new Set(held.map(symbolOf));
  const seen = new Set();
  return (Array.isArray(result?.results) ? result.results : [])
    .filter(row => {
      const symbol = symbolOf(row?.symbol);
      const rating = Number(row?.overallRating);
      return symbol && !excluded.has(symbol) && Number.isInteger(rating) && rating > 70 && rating <= 100;
    })
    .flatMap(row => {
      const evidence = row.ratingEvidence;
      if (evidence?.provenance?.origin !== 'VERIFIED_MARKET' || !evidence?.marketSession?.asOf || symbolOf(evidence.symbol) !== symbolOf(row.symbol)) return [];
      try {
        const { eligible, score } = overallRatingFromStock(evidence, null, 'balanced');
        return eligible && Number.isFinite(score) && score > 70 ? [{ ...row, deepAnalysisRating: score }] : [];
      } catch { return []; }
    })
    .sort((a, b) => b.deepAnalysisRating - a.deepAnalysisRating || Number(b.overallRating) - Number(a.overallRating))
    .filter(row => {
      const symbol = symbolOf(row.symbol);
      if (seen.has(symbol)) return false;
      seen.add(symbol);
      return true;
    })
    .slice(0, count);
}

export function useRatedCandidates(enabled, held = [], count = 50) {
  const result = ref(null);
  const loading = ref(false);
  const error = ref('');
  let request = 0;
  async function load() {
    const id = ++request;
    result.value = null;
    error.value = '';
    loading.value = true;
    try {
      const data = await fetchGyanwireRecommendations('balanced', { limit: 50, exclude: [...new Set(unref(held).map(symbolOf).filter(Boolean))] });
      if (id === request) result.value = data;
    } catch (err) {
      if (id === request) error.value = err.message || 'Verified ratings unavailable.';
    } finally {
      if (id === request) loading.value = false;
    }
  }
  watch(() => [unref(enabled), unref(held).map(symbolOf).join(','), unref(count)], ([active]) => {
    if (active) load();
    else { ++request; result.value = null; loading.value = false; error.value = ''; }
  }, { immediate: true });
  return { result, loading, error, load };
}
