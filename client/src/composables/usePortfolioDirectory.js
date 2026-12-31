import { ref, watch } from 'vue';
import { fetchPortfolioDirectory } from '../services/analytics.service.js';
import { knownTaxonomy } from '../utils/deepAnalysisTaxonomy.js';

const norm = value => String(value || '').trim().toUpperCase();

/** Require exactly one issuer for each broker ticker, taking exchange/ISIN into account. */
export function matchDirectoryHolding(holding, rows) {
  const matches = rows.filter(row => norm(row.symbol) === norm(holding.symbol)
    && (!holding.exchange || norm(row.exchange) === norm(holding.exchange))
    && (!holding.isin || norm(row.isin) === norm(holding.isin)));
  if (!matches.length) return null;
  if (matches.length > 1) {
    const identities = matches.map(row => norm(row.isin) || row.listingId);
    if (identities.some(id => !id) || new Set(identities).size !== 1) return null;
  }
  return matches.find(row => knownTaxonomy(row.sector)) || matches[0];
}

export function usePortfolioDirectory(holdings, enabled) {
  const directory = ref([]);
  const loading = ref(false);
  const error = ref('');
  let request = 0;
  watch(() => [enabled.value, holdings.value.map(h => [h.symbol,h.exchange,h.isin].join('|')).join(',')], async () => {
    const id = ++request;
    directory.value = [];
    error.value = '';
    loading.value = false;
    if (!enabled.value) return;
    const symbols = [...new Set(holdings.value.map(h => h.symbol).filter(Boolean))];
    loading.value = true;
    try {
      for (let i = 0; i < symbols.length; i += 100) {
        const rows = await fetchPortfolioDirectory(symbols.slice(i, i+100));
        if (id !== request) return;
        if (Array.isArray(rows)) directory.value = [...directory.value, ...rows];
      }
    } catch (err) {
      if (id === request) error.value = err.message || 'Directory unavailable';
    } finally {
      if (id === request) loading.value = false;
    }
  }, { immediate: true });
  return { directory, loading, error };
}

/** Present incomplete market-value coverage without pretending unmapped companies are absent. */
export function sectorExposure(holdings, rows) {
  const groups = new Map();
  let total = 0, mapped = 0, unpriced = 0;
  for (const holding of holdings) {
    const value = holding.value == null || holding.value === '' ? NaN : Number(holding.value);
    const quantity = Number(holding.quantity), price = Number(holding.price);
    const amount = Number.isFinite(value) && value > 0 ? value : quantity > 0 && price > 0 ? quantity * price : null;
    if (amount == null) { unpriced++; continue; }
    total += amount;
    const listing = matchDirectoryHolding(holding, rows);
    const name = knownTaxonomy(listing?.sector) ? listing.sector : 'Unclassified';
    if (name !== 'Unclassified') mapped += amount;
    const group = groups.get(name) || {name, amount:0, names:[]};
    group.amount += amount;
    group.names.push(holding.symbol);
    groups.set(name,group);
  }
  return { coverage: total > 0 ? mapped/total : null, unpriced, groups:[...groups.values()].sort((a,b) => b.amount-a.amount).map(g => ({...g, weight: total > 0 ? g.amount/total : null})) };
}
