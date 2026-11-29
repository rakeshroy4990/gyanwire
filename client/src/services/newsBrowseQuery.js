import { DEFAULT_BROWSE, SIGNAL_TYPES, SORTS, WINDOWS } from './news.service.js';

const QUERY_KEYS = ['sort', 'signal', 'window', 'business', 'minImpact', 'must'];

function normalizeSignals(list) {
  const seen = new Set();
  for (const raw of list || []) {
    const key = String(raw || '').trim().toLowerCase();
    if (SIGNAL_TYPES.includes(key)) seen.add(key);
  }
  return SIGNAL_TYPES.filter((key) => seen.has(key));
}

/** Clean browse options: unknown values fall back to defaults. */
export function normalizeBrowse(input = {}, defaults = DEFAULT_BROWSE) {
  const sort = SORTS.includes(input.sort) ? input.sort : defaults.sort;
  const days = Number(input.windowDays);
  const minImpact = Math.max(0, Math.min(100, Math.round(Number(input.minImpact) || 0)));
  return {
    sort,
    signals: normalizeSignals(input.signals),
    windowDays: WINDOWS.includes(days) ? days : defaults.windowDays,
    businessOnly: Boolean(input.businessOnly),
    minImpact,
    mustKnow: Boolean(input.mustKnow),
  };
}

/** Reads `?sort=&signal=a,b&window=7d&business=1&minImpact=` into browse options. */
export function browseFromQuery(query = {}, defaults = DEFAULT_BROWSE) {
  const text = (key) => (typeof query[key] === 'string' ? query[key] : '');
  const windowDays = parseInt(text('window').replace(/d$/i, ''), 10);
  return normalizeBrowse({
    sort: text('sort').toLowerCase() || defaults.sort,
    signals: text('signal').split(','),
    windowDays: Number.isFinite(windowDays) ? windowDays : defaults.windowDays,
    businessOnly: ['1', 'true'].includes(text('business').toLowerCase()),
    minImpact: text('minImpact'),
    mustKnow: ['1', 'true'].includes(text('must').toLowerCase()),
  }, defaults);
}

/** Route query for browse options. Defaults are omitted so plain links stay clean. */
export function browseToQuery(browse = {}, defaults = DEFAULT_BROWSE) {
  const clean = normalizeBrowse(browse, defaults);
  const out = {};
  if (clean.sort !== defaults.sort) out.sort = clean.sort;
  if (clean.signals.length) out.signal = clean.signals.join(',');
  if (clean.windowDays !== defaults.windowDays) out.window = `${clean.windowDays}d`;
  if (clean.businessOnly) out.business = '1';
  if (clean.minImpact > 0) out.minImpact = String(clean.minImpact);
  if (clean.mustKnow) out.must = '1';
  return out;
}

/** Existing query with browse keys replaced by the given options. */
export function mergeBrowseQuery(query = {}, browse = {}, defaults = DEFAULT_BROWSE) {
  const rest = { ...query };
  for (const key of QUERY_KEYS) delete rest[key];
  return { ...rest, ...browseToQuery(browse, defaults) };
}

export function hasBrowseQuery(query = {}) {
  return QUERY_KEYS.some((key) => typeof query[key] === 'string' && query[key] !== '');
}

export function isDefaultBrowse(browse = {}, defaults = DEFAULT_BROWSE) {
  return Object.keys(browseToQuery(browse, defaults)).length === 0;
}
