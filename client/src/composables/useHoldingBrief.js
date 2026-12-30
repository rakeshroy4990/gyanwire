import { ref } from 'vue';
import { fetchHoldingBrief } from '../services/tickertape.service.js';

/** Loads the multi-site holding brief for one symbol. */
export function useHoldingBrief() {
  const brief = ref(null);
  const loading = ref(false);
  const error = ref('');
  let requestId = 0;

  async function load(symbol, selection = null, signal) {
    const ticker = String(symbol || '').trim().toUpperCase();
    const id = ++requestId;
    error.value = '';
    brief.value = null;
    if (!ticker) {
      loading.value = false;
      return;
    }
    loading.value = true;
    try {
      const bse = selection?.exchange === 'BSE';
      const data = signal ? await fetchHoldingBrief([ticker], { selection, signal }) : await (bse ? fetchHoldingBrief([ticker], { selection }) : fetchHoldingBrief([ticker]));
      if (id !== requestId) return;
      const rows = data?.holdings || [];
      const match = rows.find((row) => String(row?.symbol || '').toUpperCase() === ticker
        && (!bse || (row.exchange === 'BSE'
          && (selection.listingId == null || String(row.listingId) === String(selection.listingId))
          && (!selection.isin || row.isin === selection.isin))));
      const unlabeled = !bse && rows.length === 1 && !String(rows[0]?.symbol || '').trim() ? rows[0] : null;
      brief.value = match || unlabeled || null;
    } catch (err) {
      if (id !== requestId) return;
      error.value = err.message || 'Could not load published detail.';
      brief.value = null;
    } finally {
      if (id === requestId) loading.value = false;
    }
  }

  return { brief, loading, error, load };
}
