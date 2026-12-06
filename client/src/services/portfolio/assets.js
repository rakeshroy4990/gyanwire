const CLASSES = new Set(['equity', 'etf', 'sgb', 'mf', 'other']);

/** equity | etf | sgb | mf | other. SGB is the symbol. ETF and MF come from the row or reference data. */
export function assetClassOf(row) {
  const explicit = String(row?.assetClass || '').toLowerCase();
  if (CLASSES.has(explicit)) return explicit;
  const symbol = String(row?.symbol || row?.tradingsymbol || '').toUpperCase();
  if (/^SGB/.test(symbol)) return 'sgb';
  return 'equity';
}

/** Sector, single-stock, top-5, and winner rules apply to these classes. */
export function inWeightRules(assetClass) {
  return assetClass === 'equity' || assetClass === 'etf';
}
