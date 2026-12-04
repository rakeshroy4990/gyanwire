import { apiUrl } from './apiBase.js';
import { readNdjson } from './newsStream.js';

const PAGE_SIZE = 10;
/** Server widens 1d → 7d → 30d in memory; client asks once for the month. */
const INDUSTRY_WINDOWS = [1, 7, 30];
const WARMING_RETRY_MS = 1500;

const SORTS = ['top', 'popular', 'business', 'newest'];
const SIGNAL_TYPES = ['launch', 'funding', 'approval', 'regulation', 'pricing', 'shortage', 'research', 'opinion'];
const WINDOWS = [1, 7, 30];
const DEFAULT_BROWSE = Object.freeze({
  sort: 'top',
  signals: [],
  windowDays: 7,
  businessOnly: false,
  minImpact: 0,
  mustKnow: false,
});

/** Sort and filters shared by browse and must-know. Defaults are left off the URL. */
function appendBrowseParams(params, browse = {}) {
  const sort = SORTS.includes(browse.sort) ? browse.sort : DEFAULT_BROWSE.sort;
  params.set('sort', sort);
  const signals = Array.isArray(browse.signals) ? browse.signals.filter((s) => SIGNAL_TYPES.includes(s)) : [];
  if (signals.length) params.set('signal', signals.join(','));
  if (browse.businessOnly) params.set('businessOnly', 'true');
  const minImpact = Number(browse.minImpact) || 0;
  if (minImpact > 0) params.set('minImpact', String(Math.min(100, minImpact)));
}

function browseWindow(browse = {}, fallback = 7) {
  const days = Number(browse.windowDays);
  return WINDOWS.includes(days) ? days : fallback;
}

/** The news API accepts only 1d, 7d, and 30d. A wider ask, such as 14, uses 30. */
function allowedWindow(days, fallback = 7) {
  const value = Number(days);
  if (WINDOWS.includes(value)) return value;
  if (value > 7) return 30;
  return fallback;
}

function buildQuery({ limit = PAGE_SIZE, page = 1, sub = null, country = null, windowDays = 7, browse = {} } = {}) {
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  params.set('page', String(page));
  params.set('intent', 'products');
  params.set('window', `${allowedWindow(windowDays)}d`);
  if (sub) params.set('sub', sub);
  if (country) params.set('country', country);
  appendBrowseParams(params, browse);
  return params.toString();
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function resultCount(data) {
  if (Array.isArray(data?.results)) return data.results.length;
  if (Array.isArray(data?.items)) return data.items.length;
  const returned = Number(data?.returned);
  return Number.isFinite(returned) ? returned : 0;
}

async function parseJson(res) {
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    const error = new Error(payload.message || 'Could not load product news.');
    error.status = res.status;
    error.code = payload.errorCode;
    throw error;
  }
  return payload.data || {};
}

async function readNewsResponse(res, { wantStream, onItem } = {}) {
  if (!res.ok) {
    return parseJson(res);
  }
  const contentType = res.headers.get('content-type') || '';
  if (wantStream && contentType.includes('ndjson')) {
    let frame = {};
    await readNdjson(res, async (event) => {
      if (event?.type === 'meta') {
        frame = event;
      } else if (event?.type === 'item') {
        if (typeof onItem === 'function') {
          await onItem(event.item);
        }
      } else if (event?.type === 'error') {
        throw new Error(event.message || 'Could not load product news.');
      } else if (event?.type === 'done') {
        frame = { ...frame, returned: event.returned };
      }
    });
    return frame;
  }
  return parseJson(res);
}

/** Industry browse for one page (newest first). Page 1 streams NDJSON when onItem is set. */
export async function fetchIndustryNews({
  industry,
  sub = null,
  country = null,
  page = 1,
  limit = PAGE_SIZE,
  windowDays = 7,
  browse = {},
  signal,
  onItem,
} = {}) {
  const qs = buildQuery({ limit, page, sub, country, windowDays, browse });
  const wantStream = page === 1 && typeof onItem === 'function';
  const res = await fetch(apiUrl(`/api/news/${encodeURIComponent(industry)}?${qs}`), {
    credentials: 'include',
    cache: 'no-store',
    signal,
    headers: { Accept: wantStream ? 'application/x-ndjson, application/json' : 'application/json' },
  });
  return readNewsResponse(res, { wantStream, onItem });
}

/**
 * Page 1: one request for the selected window (default 7 days).
 * Retries once when the feed is still warming up with no rows.
 */
export async function fetchIndustryNewsChunks({
  industry,
  sub = null,
  country = null,
  page = 1,
  limit = PAGE_SIZE,
  browse = {},
  signal,
  onItem,
  onChunk,
} = {}) {
  const windowDays = browseWindow(browse);
  if (page > 1) {
    return fetchIndustryNews({
      industry,
      sub,
      country,
      page,
      limit,
      windowDays,
      browse,
      signal,
    });
  }

  const load = () => fetchIndustryNews({
    industry,
    sub,
    country,
    page: 1,
    limit,
    windowDays,
    browse,
    signal,
    onItem,
  });

  let data = await load();
  if (data?.freshness === 'warming_up' && resultCount(data) === 0 && !signal?.aborted) {
    // Let the UI show the fetching banner once, then retry after ingest has a moment.
    if (typeof onChunk === 'function') {
      await onChunk(data, Number(data.windowDays) || windowDays);
    }
    await sleep(WARMING_RETRY_MS, signal);
    data = await load();
  }

  // Still empty after retry: settle as a real empty window, not perpetual "fetching".
  if (data?.freshness === 'warming_up' && resultCount(data) === 0) {
    const days = Number(data.windowDays) > 0 ? Number(data.windowDays) : windowDays;
    data = {
      ...data,
      freshness: days === 1 ? 'last 24 hours' : `last ${days} days`,
      windowDays: days,
      message: data.message || 'No product news yet.',
    };
  }

  if (typeof onChunk === 'function') {
    await onChunk(data, Number(data.windowDays) || windowDays);
  }
  return data;
}

/** Default pool browse (JSON). Falls back to NDJSON stream for page 1 when preferred. */
export async function fetchDefaultNews({
  country = null,
  page = 1,
  limit = PAGE_SIZE,
  browse = {},
  signal,
  onItem,
} = {}) {
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  params.set('page', String(page));
  params.set('intent', 'products');
  params.set('window', `${browseWindow(browse)}d`);
  if (country) params.set('country', country);
  appendBrowseParams(params, browse);

  const wantStream = page === 1 && typeof onItem === 'function';
  const res = await fetch(apiUrl(`/api/news/default?${params}`), {
    credentials: 'include',
    cache: 'no-store',
    signal,
    headers: { Accept: wantStream ? 'application/x-ndjson, application/json' : 'application/json' },
  });
  return readNewsResponse(res, { wantStream, onItem });
}

/** Must-know page: one hero story plus the top stories per category. Window defaults to 7 days. */
export async function fetchMustKnow({
  perCategory = 3,
  country = null,
  categories = [],
  browse = {},
  signal,
} = {}) {
  const params = new URLSearchParams();
  params.set('perCategory', String(perCategory));
  params.set('window', `${browseWindow(browse, 7)}d`);
  if (country) params.set('country', country);
  if (Array.isArray(categories) && categories.length) params.set('categories', categories.join(','));
  appendBrowseParams(params, browse);
  const res = await fetch(apiUrl(`/api/news/must-know?${params}`), {
    credentials: 'include',
    cache: 'no-store',
    signal,
    headers: { Accept: 'application/json' },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.success === false) {
    const error = new Error(payload.message || 'Could not load must-know news.');
    error.status = res.status;
    error.code = payload.errorCode;
    throw error;
  }
  return payload.data || {};
}

export {
  PAGE_SIZE,
  INDUSTRY_WINDOWS,
  WARMING_RETRY_MS,
  SORTS,
  SIGNAL_TYPES,
  WINDOWS,
  DEFAULT_BROWSE,
};
