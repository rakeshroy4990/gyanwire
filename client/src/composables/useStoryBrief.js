import { ref } from 'vue';
import { requestStoryBrief } from '../services/actionPlan.service.js';

const FIELD_LABELS = {
  whatHappened: 'What happened',
  numbers: 'Numbers and dates',
  who: 'Who is involved',
  whoPays: 'Who would pay',
  existing: 'What already exists',
  constraint: 'Constraint or opening',
};

export function fieldLabel(field) {
  return FIELD_LABELS[field] || 'From the web';
}

export function useStoryBrief() {
  const lines = ref([]);
  const status = ref('');
  const loadedKey = ref('');
  const pendingKey = ref('');

  async function load({ ideaId, headline } = {}) {
    const title = String(headline || '').trim();
    const key = `${ideaId || ''}|${title}`;
    if (!title) {
      lines.value = [];
      status.value = 'empty';
      loadedKey.value = '';
      return;
    }
    if (status.value === 'ready' && loadedKey.value === key) return;
    if (status.value === 'loading' && pendingKey.value === key) return;
    pendingKey.value = key;
    status.value = 'loading';
    try {
      const data = await requestStoryBrief({ ideaId, headline: title });
      const found = Array.isArray(data?.lines) ? data.lines : [];
      if (data?.status === 'ready' && found.length) {
        lines.value = found;
        status.value = 'ready';
        loadedKey.value = key;
        return;
      }
      lines.value = [];
      status.value = 'empty';
      loadedKey.value = '';
    } catch {
      lines.value = [];
      status.value = 'empty';
      loadedKey.value = '';
    } finally {
      if (pendingKey.value === key) pendingKey.value = '';
    }
  }

  return { lines, status, load };
}
