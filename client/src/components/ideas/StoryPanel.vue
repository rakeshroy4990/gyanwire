<script setup>
import { computed } from 'vue';
import { ExternalLink, HandCoins } from '@lucide/vue';
import MetaLine from '../ui/MetaLine.vue';
import { safeHttpUrl } from '../../utils/safeUrl.js';
import { signalLabel, whyLine } from '../../utils/newsCard.js';
import { sourceHost, storyFacts } from '../../utils/storyFacts.js';

const props = defineProps({
  story: { type: Object, required: true },
});

const url = computed(() => safeHttpUrl(props.story.url));
const host = computed(() => sourceHost(props.story.url, props.story.source));
const signal = computed(() => signalLabel(props.story.signalType));
const whoPays = computed(() => whyLine({ why: props.story.why || props.story.whyIdea }));
const facts = computed(() => {
  const skip = new Set([whoPays.value, props.story.title].map((t) => String(t || '').trim().toLowerCase()));
  return storyFacts(props.story).filter((fact) => !skip.has(fact.toLowerCase())).slice(0, 2);
});
const meta = computed(() => [
  signal.value && { text: signal.value, accent: true },
  props.story.industry && { text: props.story.industry },
  host.value && { text: host.value },
].filter(Boolean));
</script>

<template>
  <aside class="story-panel" aria-labelledby="story-title">
    <p class="story-panel__kicker">The story</p>
    <MetaLine v-if="meta.length" :items="meta" />
    <h1 id="story-title" class="story-panel__title">{{ story.title || 'This story' }}</h1>
    <ul v-if="facts.length" class="story-panel__facts">
      <li v-for="fact in facts" :key="fact">{{ fact }}</li>
    </ul>
    <div v-if="whoPays" class="story-panel__pays">
      <HandCoins class="ui-icon" aria-hidden="true" />
      <div>
        <p class="story-panel__pays-label">Who could pay</p>
        <p class="story-panel__pays-text">{{ whoPays }}</p>
      </div>
    </div>
    <a v-if="url" class="story-panel__link" :href="url" target="_blank" rel="noopener noreferrer">
      Read the article <ExternalLink class="ui-icon" aria-hidden="true" />
    </a>
  </aside>
</template>
