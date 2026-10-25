<script setup>
import { computed } from 'vue';
import { sourceHost } from '../../utils/storyFacts.js';

const props = defineProps({
  facts: { type: Array, default: () => [] },
  url: { type: String, default: '' },
  source: { type: String, default: '' },
});

const label = computed(() => sourceHost(props.url, props.source));
</script>

<template>
  <section v-if="facts.length || url" class="story-facts" aria-label="From this story">
    <p class="idea-card__label">From this story</p>
    <ul v-if="facts.length">
      <li v-for="fact in facts" :key="fact">{{ fact }}</li>
    </ul>
    <p v-if="url">
      <a :href="url" target="_blank" rel="noopener noreferrer">{{ label || 'Open original article' }}</a>
    </p>
  </section>
</template>
