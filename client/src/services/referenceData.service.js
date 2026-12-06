import { BENCHMARKS } from './concentration/benchmark.js';
import { OVERRIDES } from './concentration/overrides.js';
import { TAX } from './concentration/thresholds.js';
import { UNIVERSE } from './concentration/universe.js';

/**
 * Company name for a symbol, when the maintained map has one.
 * Returns an empty string when the symbol is not on file.
 */
export async function instrumentName(symbol) {
  const key = String(symbol || '').toUpperCase();
  return UNIVERSE[key]?.name || '';
}

/** Bundled sector benchmark, overrides, and tax rates. A later refresh can replace this snapshot. */
export function concentrationReference() {
  return {
    benchmarks: BENCHMARKS,
    overrides: OVERRIDES,
    tax: TAX,
    asOf: BENCHMARKS.nifty500.asOf,
    source: BENCHMARKS.nifty500.source,
  };
}
