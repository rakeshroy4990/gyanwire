import { shallowReactive, ref, onScopeDispose } from 'vue';
import { fetchStock10YAnalytics, fetchSavedStockPeers } from '../services/analytics.service.js';
import { useHoldingBrief } from './useHoldingBrief.js';
import { analysisAvailability } from '../utils/deepAnalysisAvailability.js';

export function sameEquity(a, b) {
  if (a.isin && b.isin) return a.isin.toUpperCase() === b.isin.toUpperCase();
  return a.symbol === b.symbol || (a.listingId != null && String(a.listingId) === String(b.listingId));
}

export async function loadComparisonStock(listing, years, signal) {
  const stock = await fetchStock10YAnalytics(listing.symbol, years, listing, signal);
  const available = analysisAvailability(stock, listing);
  if (!available.identified || stock.symbol !== listing.symbol ||
      (listing.exchange && listing.exchange !== stock.exchange)) {
    throw new Error('Listing unavailable or inconsistent. Select a specific exchange.');
  }
  const brief = useHoldingBrief();
  let peers = [];
  if (available.issuer) {
    peers = await fetchSavedStockPeers([], years, stock.symbol, stock.fundamentals?.sector || stock.sector, stock.listingId, signal);
    if (!Array.isArray(peers)) throw new Error('Peer data unavailable');
    await brief.load(stock.symbol, listing, signal);
    if (brief.error.value) throw new Error('Issuer detail unavailable');
  }
  return { stock, peers: peers.filter(p => p?.found), brief: brief.brief.value, available, loaded: Date.now() };
}

// One instance per signed-in account. Rows cache only the current selection and snapshot.
export function useStockComparison(years, load = loadComparisonStock) {
  const rows = shallowReactive([]);
  const notice = ref('');
  let running = 0;
  function drain() {
    while (running < 3) {
      const row = rows.find(r => r.state === 'queued');
      if (!row) return;
      const controller = new AbortController();
      Object.assign(row, { state:'loading', controller });
      running++;
      load(row.listing, years(), controller.signal).then(data => {
        if (controller.signal.aborted) return;
        if (rows.some(other => other !== row && sameEquity(other.data?.stock || other.listing, data.stock))) {
          throw new Error('Duplicate equity. Remove one listing.');
        }
        Object.assign(row, { state:'ready', data });
      }).catch(error => {
        if (!controller.signal.aborted) Object.assign(row, { state:'error', error:error.message });
      }).finally(() => { running--; drain(); });
    }
  }
  function retry(row) {
    row.controller?.abort();
    Object.assign(row, { data:null, error:'', state:'queued' });
    drain();
  }
  function add(input) {
    const {symbol, exchange, isin, series, listingId, companyName} = input;
    if (!symbol) return;
    if (rows.length >= 10) { notice.value='Select up to 10 companies.'; return; }
    if (rows.some(r => sameEquity(r.data?.stock || r.listing, input))) {
      notice.value='Already selected. Remove the existing listing to switch exchange.';
      return;
    }
    notice.value='';
    rows.push(shallowReactive({ listing:{symbol,exchange,isin,series,listingId,companyName}, state:'queued' }));
    drain();
  }
  function remove(row) {
    row.controller?.abort();
    rows.splice(rows.indexOf(row),1);
    notice.value='';
  }
  function clear() { [...rows].forEach(remove); }
  onScopeDispose(clear);
  return { rows, notice, add, remove, clear, retry, refresh: () => rows.forEach(retry) };
}
