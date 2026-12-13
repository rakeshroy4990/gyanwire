const STORAGE_KEY = 'gyanwire:no-opportunity:v2';
const LEGACY_KEYS = ['gyanwire:no-opportunity:v1'];
const MAX_ENTRIES = 80;
const memoryMap = new Map();

if (typeof sessionStorage !== 'undefined') {
  try {
    LEGACY_KEYS.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // Ignore storage cleanup errors.
  }
}

function normalizeUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    parsed.hash = '';
    return parsed.toString().replace(/\/$/, '').toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}

function readMap() {
  const merged = Object.fromEntries(memoryMap.entries());
  if (typeof sessionStorage === 'undefined') return merged;
  try {
    const parsed = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}');
    if (parsed && typeof parsed === 'object') {
      return { ...parsed, ...merged };
    }
  } catch {
    // Ignore storage read errors.
  }
  return merged;
}

function writeMap(map) {
  memoryMap.clear();
  const entries = Object.entries(map);
  const sliced = entries.length > MAX_ENTRIES ? entries.slice(entries.length - MAX_ENTRIES) : entries;
  sliced.forEach(([k, v]) => memoryMap.set(k, v));
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(sliced)));
  } catch {
    // Ignore private-mode storage failures.
  }
}

export function rememberRejectedStory(url, reason = '') {
  const key = normalizeUrl(url);
  if (!key) return;
  const map = readMap();
  map[key] = String(reason || 'No clear buyer or buying moment found.').trim().slice(0, 180);
  writeMap(map);
}

export function rejectedStoryReason(url) {
  const key = normalizeUrl(url);
  if (!key) return '';
  const map = readMap();
  return typeof map[key] === 'string' ? map[key] : '';
}

export function isRejectedStory(url) {
  return Boolean(rejectedStoryReason(url));
}

export function forgetRejectedStory(url) {
  const key = normalizeUrl(url);
  if (!key) return;
  const map = readMap();
  if (!(key in map)) return;
  delete map[key];
  writeMap(map);
}

export function clearRejectedStories() {
  memoryMap.clear();
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore.
  }
}
