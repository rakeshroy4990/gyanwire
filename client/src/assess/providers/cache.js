const store = new Map();

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function isMarketHours(now = new Date()) {
  // IST rough session window 09:15–15:30 weekdays
  const utc = now.getTime() + now.getTimezoneOffset() * 60_000;
  const ist = new Date(utc + 5.5 * 3_600_000);
  const day = ist.getDay();
  if (day === 0 || day === 6) return false;
  const minutes = ist.getHours() * 60 + ist.getMinutes();
  return minutes >= (9 * 60 + 15) && minutes <= (15 * 60 + 30);
}

export function cacheGet(kind, symbol) {
  const key = `${kind}:${symbol}:${todayKey()}`;
  const hit = store.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    store.delete(key);
    return null;
  }
  return hit.value;
}

export function cacheSet(kind, symbol, value, ttlMs) {
  const key = `${kind}:${symbol}:${todayKey()}`;
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

export function fundamentalsTtlMs() {
  return 24 * 60 * 60 * 1000;
}

export function pricesTtlMs(now = new Date()) {
  return isMarketHours(now) ? 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
}

export function cacheClear(kind, symbol) {
  const key = `${kind}:${symbol}:${todayKey()}`;
  store.delete(key);
}
