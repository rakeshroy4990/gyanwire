import { onMounted, ref } from 'vue';
import { loadResearchIndustries } from '../services/industries.service.js';

/** Industry names from the research catalog, loaded once per component. */
export function useIndustryNames({ fallback = [], limit = 12 } = {}) {
  const names = ref(fallback);
  const loaded = ref(false);

  async function load() {
    try {
      const res = await loadResearchIndustries();
      const list = (res?.catalog || []).map((item) => item.name).filter(Boolean);
      if (list.length) names.value = list.slice(0, limit);
    } catch {
      // keep fallback
    } finally {
      loaded.value = true;
    }
  }

  onMounted(load);

  return { names, loaded, load };
}
