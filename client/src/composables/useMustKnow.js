import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { loadResearchIndustries } from '../services/industries.service.js';
import { DEFAULT_BROWSE, fetchMustKnow } from '../services/news.service.js';
import { browseFromQuery, mergeBrowseQuery, normalizeBrowse } from '../services/newsBrowseQuery.js';

/** Must-know reads the last week by default; browse reads the month. */
export const MUST_KNOW_DEFAULTS = Object.freeze({ ...DEFAULT_BROWSE, windowDays: 7 });
const PER_CATEGORY = 3;
const NOT_NEWS = new Set(['GitHub']);

export function categoriesFromQuery(query = {}) {
  const raw = typeof query.cat === 'string' ? query.cat : '';
  return [...new Set(raw.split(',').map((name) => name.trim()).filter(Boolean))];
}

/** Route query for the must-know page: browse keys plus `cat`. */
export function mustKnowQuery(query = {}, browse = {}, categories = []) {
  const next = mergeBrowseQuery(query, browse, MUST_KNOW_DEFAULTS);
  delete next.cat;
  if (categories.length) next.cat = categories.join(',');
  return next;
}

/** Browse link for a category's "See all", keeping the current sort and filters. */
export function seeAllLocation(category, browse = {}) {
  return {
    name: 'research',
    query: { industry: category, ...mergeBrowseQuery({}, browse, DEFAULT_BROWSE) },
  };
}

export function useMustKnow() {
  const route = useRoute();
  const router = useRouter();

  const browse = ref(browseFromQuery(route.query, MUST_KNOW_DEFAULTS));
  const selectedCategories = ref(categoriesFromQuery(route.query));
  const catalog = ref([]);
  const hero = ref(null);
  const sections = ref([]);
  const freshness = ref('');
  const isLoading = ref(false);
  const error = ref('');
  let requestId = 0;
  let abort = null;

  async function load() {
    const id = ++requestId;
    abort?.abort();
    const controller = new AbortController();
    abort = controller;
    isLoading.value = true;
    error.value = '';
    try {
      const data = await fetchMustKnow({
        perCategory: PER_CATEGORY,
        categories: selectedCategories.value,
        browse: browse.value,
        signal: controller.signal,
      });
      if (id !== requestId) return;
      hero.value = data.hero || null;
      sections.value = Array.isArray(data.sections) ? data.sections : [];
      freshness.value = data.freshness || '';
    } catch (err) {
      if (err?.name === 'AbortError' || id !== requestId) return;
      hero.value = null;
      sections.value = [];
      error.value = err?.message || 'Could not load must-know news.';
    } finally {
      if (id === requestId) isLoading.value = false;
    }
  }

  function syncQuery() {
    const next = mustKnowQuery(route.query, browse.value, selectedCategories.value);
    if (JSON.stringify(next) === JSON.stringify(route.query)) return;
    router.replace({ query: next }).catch(() => {});
  }

  function setBrowse(next) {
    const clean = normalizeBrowse({ ...browse.value, ...next }, MUST_KNOW_DEFAULTS);
    if (JSON.stringify(clean) === JSON.stringify(browse.value)) return;
    browse.value = clean;
    syncQuery();
    load();
  }

  function setCategories(list) {
    const clean = [...new Set((list || []).filter(Boolean))];
    if (JSON.stringify(clean) === JSON.stringify(selectedCategories.value)) return;
    selectedCategories.value = clean;
    syncQuery();
    load();
  }

  function reset() {
    browse.value = normalizeBrowse(MUST_KNOW_DEFAULTS, MUST_KNOW_DEFAULTS);
    selectedCategories.value = [];
    syncQuery();
    load();
  }

  onMounted(async () => {
    load();
    try {
      const { catalog: rows } = await loadResearchIndustries();
      catalog.value = (rows || []).map((row) => row.name).filter((name) => name && !NOT_NEWS.has(name));
    } catch {
      catalog.value = [];
    }
  });

  onBeforeUnmount(() => abort?.abort());

  return {
    browse,
    selectedCategories,
    catalog,
    hero,
    sections,
    freshness,
    isLoading,
    error,
    load,
    setBrowse,
    setCategories,
    reset,
  };
}
