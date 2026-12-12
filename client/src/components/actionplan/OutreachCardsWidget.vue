<script setup>
import { ref } from 'vue';
import { Check, Copy, MessageSquare } from '@lucide/vue';

defineProps({
  templates: { type: Array, default: () => [] },
});

const copiedIndex = ref(-1);

async function copy(text, idx) {
  if (!text || !navigator.clipboard) return;
  try {
    await navigator.clipboard.writeText(text);
    copiedIndex.value = idx;
    setTimeout(() => {
      if (copiedIndex.value === idx) copiedIndex.value = -1;
    }, 1800);
  } catch {
    // ignore
  }
}
</script>

<template>
  <section v-if="templates.length" class="artifact-card artifact-card--outreach" aria-label="Copy-ready outreach scripts">
    <header class="artifact-card__head">
      <span class="artifact-card__kicker"><MessageSquare class="ui-icon" aria-hidden="true" /> Copy-Ready Scripts</span>
    </header>
    <div class="outreach-list">
      <article v-for="(tpl, idx) in templates" :key="`${tpl.label}-${idx}`" class="outreach-item">
        <header class="outreach-item__head">
          <strong>{{ tpl.label || 'Script' }}</strong>
          <span v-if="tpl.channel" class="outreach-item__channel">{{ tpl.channel }}</span>
          <button type="button" class="btn btn--ghost outreach-item__copy" @click="copy(tpl.text, idx)">
            <component :is="copiedIndex === idx ? Check : Copy" class="ui-icon" aria-hidden="true" />
            {{ copiedIndex === idx ? 'Copied' : 'Copy' }}
          </button>
        </header>
        <p class="outreach-item__text">{{ tpl.text }}</p>
      </article>
    </div>
  </section>
</template>
