import { computed, onMounted, ref } from 'vue';
import { EXAMPLE_SHOWCASE, fetchShowcase, normalizeShowcase } from '../services/showcase.service.js';

export function useShowcase() {
  const live = ref([]);
  const loaded = ref(false);

  const items = computed(() => (live.value.length ? live.value : EXAMPLE_SHOWCASE));
  const isExample = computed(() => !live.value.length);

  onMounted(async () => {
    try {
      live.value = normalizeShowcase(await fetchShowcase(3));
    } catch {
      live.value = [];
    } finally {
      loaded.value = true;
    }
  });

  return { items, isExample, loaded };
}

export const EFFORT_LABELS = {
  hours: 'A few hours',
  days: 'A few days',
  weeks: 'A few weeks',
};

export function effortLabel(effort) {
  return EFFORT_LABELS[String(effort || '').toLowerCase()] || '';
}
