import { currentWebQuote } from './deepAnalysisStockInput.js';

export function resolvedIssuer(stock) {
  if (!stock || stock.research?.issuerResolved === false) return false;
  if (stock.found) return true;
  return Boolean(stock.listingId && stock.isin && stock.exchange && stock.issuerSymbol
    && stock.research?.listingResolved !== false && stock.fundamentals);
}

// Only the final analysis series governs history eligibility. A raw archive may
// accompany a separately verified series for the same listing.
export function analysisAvailability(stock, selection = {}, conflict = false) {
  const mismatch = ['symbol','exchange','listingId','isin','series'].some(key =>
    selection[key] && (stock?.[key] || selection.listingId) &&
    String(selection[key]).toUpperCase() !== String(stock?.[key]).toUpperCase());
  const identified = Boolean(stock && !conflict && !mismatch &&
    (stock.found || stock.listingId) && stock.research?.listingResolved !== false);
  const inactive = ['SUSPENDED','DELISTED'].includes(stock?.status);
  const archive = stock?.coverage;
  const restricted = !identified || inactive || !stock.found || Boolean(archive &&
    (archive.basis !== 'TOTAL_RETURN' || archive.missingArchives > 0));
  return {
    identified, inactive, restricted,
    issuer: identified && resolvedIssuer(stock),
    quote: identified && !inactive ? currentWebQuote(stock, selection.exchange) : null,
    history: !identified ? 'Select a listing' : inactive ? stock.status :
      !stock.found ? 'No trades in this period' : !restricted ? 'Available' :
      archive.missingArchives > 0 ? 'Archive gaps' : 'Unverified adjustments',
  };
}
