<script setup>
import { computed, ref } from 'vue';
import { Check, Copy, ExternalLink, GitBranch, Terminal } from '@lucide/vue';

const props = defineProps({
  repo: { type: Object, required: true },
});

const copied = ref(false);
const fullName = computed(() => props.repo.repo || props.repo.name || '');
const url = computed(() => props.repo.url || (fullName.value.includes('/') ? `https://github.com/${fullName.value}` : ''));
const cloneCmd = computed(() => (url.value ? `git clone ${url.value}.git` : ''));

async function copyCmd() {
  if (!cloneCmd.value || !navigator.clipboard) return;
  try {
    await navigator.clipboard.writeText(cloneCmd.value);
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 1800);
  } catch {
    // ignore clipboard errors
  }
}
</script>

<template>
  <section class="artifact-card artifact-card--oss" aria-label="Open-source starter repository">
    <header class="artifact-card__head">
      <span class="artifact-card__kicker"><GitBranch class="ui-icon" aria-hidden="true" /> Open-Source Starter</span>
      <a v-if="url" :href="url" target="_blank" rel="noopener noreferrer" class="artifact-card__link">
        {{ fullName }} <ExternalLink class="ui-icon" aria-hidden="true" />
      </a>
    </header>
    <p v-if="repo.why || repo.description" class="artifact-card__desc">{{ repo.why || repo.description }}</p>
    <div v-if="cloneCmd" class="oss-cmd">
      <Terminal class="ui-icon" aria-hidden="true" />
      <code>{{ cloneCmd }}</code>
      <button type="button" class="btn btn--ghost oss-cmd__copy" @click="copyCmd">
        <component :is="copied ? Check : Copy" class="ui-icon" aria-hidden="true" />
        {{ copied ? 'Copied' : 'Copy' }}
      </button>
    </div>
  </section>
</template>
