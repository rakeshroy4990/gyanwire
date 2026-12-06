import { idbGet, idbPut, STORE_PORTFOLIO } from '../indexedDb.js';
import { THRESHOLDS as T } from './thresholds.js';

function asSnapshot(value) {
  if (typeof value === 'number') return { totalValue: value };
  return value || {};
}

function farEnough(previous, now) {
  if (!previous?.savedAt && previous?.savedAt !== 0) return true;
  const savedAt = Number(previous.savedAt);
  if (!Number.isFinite(savedAt)) return true;
  const gap = now - savedAt;
  const differentDay = new Date(savedAt).toDateString() !== new Date(now).toDateString();
  return gap >= T.SNAPSHOT_MIN_GAP_HOURS * 60 * 60 * 1000 || differentDay;
}

/**
 * Compare with an earlier sync. The same session returns null.
 * A first visit returns { kind: 'first' }. An unchanged later sync returns null.
 */
export function visitDelta(previous, current, now = Date.now()) {
  const next = asSnapshot(current);
  if (!previous || previous.totalValue == null || next.totalValue == null) {
    return previous ? null : { kind: 'first' };
  }
  if (!farEnough(previous, now)) return null;
  const before = Number(previous.totalValue);
  const after = Number(next.totalValue);
  if (!Number.isFinite(before) || !Number.isFinite(after)) return null;
  const thenSymbols = previous.symbols || [];
  const nowSymbols = next.symbols || [];
  const added = nowSymbols.filter((symbol) => !thenSymbols.includes(symbol));
  const removed = thenSymbols.filter((symbol) => !nowSymbols.includes(symbol));
  const versionsKnown = previous.scoreVersion != null && next.scoreVersion != null;
  const scoringUpdated = versionsKnown && previous.scoreVersion !== next.scoreVersion;
  const scoreDelta = versionsKnown && !scoringUpdated && previous.score != null && next.score != null
    ? next.score - previous.score
    : null;
  const changed = after !== before
    || scoringUpdated
    || (scoreDelta != null && scoreDelta !== 0)
    || added.length > 0
    || removed.length > 0;
  if (!changed) return null;
  return {
    kind: 'delta',
    delta: after - before,
    previousValue: before,
    at: previous.savedAt || '',
    scoreDelta,
    scoringUpdated,
    added,
    removed,
  };
}

/** Reads the last snapshot from a different sync, then stores this one. */
export async function rememberVisit(userKey, snapshot, {
  now = Date.now(),
  read = (key) => idbGet(STORE_PORTFOLIO, key),
  write = (value) => idbPut(STORE_PORTFOLIO, value),
} = {}) {
  const key = `snapshot:${userKey || 'local'}`;
  const current = asSnapshot(snapshot);
  let previous = null;
  try {
    previous = await read(key);
  } catch {
    previous = null;
  }
  const delta = visitDelta(previous, current, now);
  if (!previous || farEnough(previous, now)) {
    try {
      await write({
        key,
        totalValue: current.totalValue,
        savedAt: now,
        score: current.score ?? null,
        scoreVersion: current.scoreVersion ?? null,
        pillars: current.pillars || [],
        symbols: current.symbols || [],
        completedStepIds: current.completedStepIds || [],
      });
    } catch {
      // The verdict does not depend on the snapshot.
    }
  }
  return delta;
}

export async function loadReviews(userKey, {
  read = (key) => idbGet(STORE_PORTFOLIO, key),
} = {}) {
  try {
    const stored = await read(`reviews:${userKey || 'local'}`);
    return stored?.items || {};
  } catch {
    return {};
  }
}

/** Saves a review date. The score is unchanged. */
export async function markReviewed(userKey, stepId, {
  now = Date.now(),
  read = (key) => idbGet(STORE_PORTFOLIO, key),
  write = (value) => idbPut(STORE_PORTFOLIO, value),
} = {}) {
  const key = `reviews:${userKey || 'local'}`;
  const items = await loadReviews(userKey, { read });
  items[stepId] = now;
  try {
    await write({ key, items });
  } catch {
    // The card can hide for this visit even if the write failed.
  }
  return items;
}
