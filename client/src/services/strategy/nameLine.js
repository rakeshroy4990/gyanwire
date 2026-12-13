import { BENCHMARKS } from '../concentration/benchmark.js';
import { HEAVYWEIGHT_BENCH, HEAVYWEIGHT_CAP } from '../concentration/thresholds.js';

/**
 * Weight line for one name.
 * A stock that is at least 5% of the Nifty 500 uses a higher line than the flat preset
 * (balanced 10% becomes 12%). A preset the user set above that line is kept.
 */
export function nameWeightLine(symbol, wCap, {
  constituents = BENCHMARKS.nifty500.constituents,
  benchLabel = BENCHMARKS.nifty500.label,
} = {}) {
  const parsed = Number(wCap);
  const preset = Number.isFinite(parsed) ? parsed : 0.10;
  const bench = constituents[String(symbol || '').toUpperCase()] || 0;
  const heavyweight = bench >= HEAVYWEIGHT_BENCH;
  const bumped = heavyweight ? Math.min(HEAVYWEIGHT_CAP, preset + 0.02) : preset;
  return {
    cap: Math.max(preset, bumped),
    heavyweight,
    benchWeight: bench > 0 ? bench : null,
    benchLabel: heavyweight ? benchLabel : null,
  };
}
