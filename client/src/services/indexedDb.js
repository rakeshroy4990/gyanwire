const DB_NAME = 'gyanwire';
const DB_VERSION = 3;
const STORE_INDUSTRIES = 'research_industries';
const STORE_OPTIONS = 'plan_options';
const STORE_VARIANTS = 'plan_variants';
const STORE_PORTFOLIO = 'portfolio_cache';

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_INDUSTRIES)) {
        db.createObjectStore(STORE_INDUSTRIES, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_OPTIONS)) {
        db.createObjectStore(STORE_OPTIONS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_VARIANTS)) {
        db.createObjectStore(STORE_VARIANTS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_PORTFOLIO)) {
        db.createObjectStore(STORE_PORTFOLIO, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export async function idbGet(storeName, key) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error || new Error('IndexedDB get failed'));
    });
  } finally {
    db.close();
  }
}

export async function idbPut(storeName, value) {
  const db = await openDb();
  try {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function idbDelete(storeName, key) {
  const db = await openDb();
  try {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    await txDone(tx);
  } finally {
    db.close();
  }
}

export { STORE_INDUSTRIES, STORE_OPTIONS, STORE_VARIANTS, STORE_PORTFOLIO };
