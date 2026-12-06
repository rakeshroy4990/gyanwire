import { idbGet, idbPut, STORE_PORTFOLIO } from '../indexedDb.js';

export const REFERENCE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function referenceIsStale(savedAt, now = Date.now()) {
  if (savedAt == null || savedAt === '') return true;
  const stamp = Number(savedAt);
  if (!Number.isFinite(stamp)) return true;
  return now - stamp >= REFERENCE_MAX_AGE_MS;
}

/**
 * IndexedDB-first reference cache. Sector names still come from the bundled NSE map.
 * Beta, dividend yield, and events are used only when a cached row has them — never filled in.
 * A weekly refresh keeps those rows and updates the timestamp.
 */
export async function loadPortfolioReference({
  now = Date.now(),
  read = (key) => idbGet(STORE_PORTFOLIO, key),
  write = (value) => idbPut(STORE_PORTFOLIO, value),
} = {}) {
  let cached = null;
  try {
    cached = await read('reference');
  } catch {
    cached = null;
  }
  const next = {
    key: 'reference',
    savedAt: cached?.savedAt || now,
    sectors: cached?.sectors && typeof cached.sectors === 'object' ? cached.sectors : {},
    betas: cached?.betas && typeof cached.betas === 'object' ? cached.betas : {},
    dividendYields: cached?.dividendYields && typeof cached.dividendYields === 'object' ? cached.dividendYields : {},
    events: Array.isArray(cached?.events) ? cached.events : [],
  };
  if (!cached || referenceIsStale(cached.savedAt, now)) {
    next.savedAt = now;
    try {
      await write(next);
    } catch {
      // The summary still runs from the bundled sector map.
    }
  }
  return next;
}
