import { idbGet, idbPut, STORE_PORTFOLIO } from '../indexedDb.js';
import { THRESHOLDS as T } from './thresholds.js';

/** Nifty 50 mix mapped onto this app's sector names. Bundled snapshot, refreshed on the cache clock. */
export const NIFTY_SECTOR_WEIGHTS = {
  'Private banks': 0.22,
  'Information technology': 0.13,
  'Oil and gas': 0.11,
  'NBFCs': 0.08,
  Automobiles: 0.07,
  'Consumer staples': 0.07,
  Pharmaceuticals: 0.04,
  Telecom: 0.04,
  Metals: 0.04,
  Power: 0.03,
  'Capital goods': 0.03,
  'PSU banks': 0.03,
  Infrastructure: 0.02,
  Cement: 0.02,
  Insurance: 0.02,
  Defence: 0.01,
  Hospitals: 0.01,
  Retail: 0.01,
  Chemicals: 0.01,
  'Real estate': 0.01,
};

export const BENCHMARK_AS_OF = '2026-11-01';
const KEY = 'benchmark:nifty50-sectors';

export function sectorGaps(measured, weights = NIFTY_SECTOR_WEIGHTS) {
  const coverage = measured?.sectorCoverage;
  if (coverage != null && coverage < T.SECTOR_COVERAGE_MIN) {
    return { paused: true, coverage, rows: [] };
  }
  const yours = new Map((measured?.sectorWeights || []).map((sector) => [sector.name, sector.weight]));
  const rows = Object.entries(weights)
    .map(([sector, benchmark]) => ({
      sector,
      benchmark,
      yours: yours.get(sector) || 0,
      gap: benchmark - (yours.get(sector) || 0),
    }))
    .filter((row) => row.gap > 0.005)
    .sort((a, b) => b.gap - a.gap || a.sector.localeCompare(b.sector))
    .slice(0, T.SECTOR_BENCHMARK_MAX_ROWS);
  return { paused: false, coverage, rows, asOf: BENCHMARK_AS_OF };
}

export async function loadSectorBenchmark({
  now = Date.now(),
  read = (key) => idbGet(STORE_PORTFOLIO, key),
  write = (value) => idbPut(STORE_PORTFOLIO, value),
} = {}) {
  const maxAge = T.BENCHMARK_REFRESH_DAYS * 24 * 60 * 60 * 1000;
  let cached = null;
  try {
    cached = await read(KEY);
  } catch {
    cached = null;
  }
  if (cached?.savedAt && now - cached.savedAt < maxAge && cached.weights) return cached;
  const next = { key: KEY, savedAt: now, asOf: BENCHMARK_AS_OF, weights: NIFTY_SECTOR_WEIGHTS };
  try {
    await write(next);
  } catch {
    // The bundled table still works for this visit.
  }
  return next;
}
