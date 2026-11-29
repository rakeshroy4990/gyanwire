import { ref } from 'vue';
import { safeHttpUrl } from '../utils/safeUrl.js';
import { whyLine } from '../utils/newsCard.js';
import {
  createIdeaCollection,
  deleteIdeaCollection,
  fetchIdeaCollection,
  listIdeaCollections,
} from '../services/ideaCollections.service.js';

const rows = ref([]);
const ready = ref(false);
let inflight = null;

function sameUrl(a, b) {
  const left = safeHttpUrl(a).replace(/\/$/, '').toLowerCase();
  const right = safeHttpUrl(b).replace(/\/$/, '').toLowerCase();
  return Boolean(left) && left === right;
}

export function useIdeaCollections() {
  async function load(force = false) {
    if (ready.value && !force && !inflight) return rows.value;
    if (inflight) return inflight;
    inflight = listIdeaCollections()
      .then((data) => {
        rows.value = Array.isArray(data?.collections) ? data.collections : [];
        ready.value = true;
        return rows.value;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  }

  function clear() {
    rows.value = [];
    ready.value = false;
  }

  function idFor(url) {
    const hit = rows.value.find((row) => sameUrl(row.newsUrl, url));
    return hit?.id || '';
  }

  async function start(item) {
    const url = safeHttpUrl(item?.url || item?.newsUrl);
    if (!url) {
      const error = new Error('That story has no link to keep.');
      error.status = 400;
      throw error;
    }
    const why = whyLine(item) || String(item?.why || '').trim();
    const data = await createIdeaCollection({
      url,
      title: String(item?.title || item?.newsTitle || '').slice(0, 300),
      industry: String(item?.industry || '').slice(0, 80),
      signalType: String(item?.signalType || '').slice(0, 40),
      why: why.slice(0, 500),
      source: String(item?.source || item?.host || '').slice(0, 120),
    });
    const row = data?.collection;
    if (row?.id) {
      rows.value = [row, ...rows.value.filter((existing) => existing.id !== row.id && !sameUrl(existing.newsUrl, row.newsUrl))];
      ready.value = true;
    }
    return data;
  }

  async function remove(id) {
    const previous = rows.value.find((row) => row.id === id) || null;
    await deleteIdeaCollection(id);
    rows.value = rows.value.filter((row) => row.id !== id);
    return previous;
  }

  function open(id) {
    return fetchIdeaCollection(id);
  }

  return {
    rows,
    ready,
    load,
    clear,
    idFor,
    start,
    remove,
    open,
  };
}
