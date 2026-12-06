<script setup>
import { RouterLink } from 'vue-router';

defineProps({
  actions: { type: Array, default: () => [] },
});
</script>

<template>
  <section v-if="actions.length" class="portfolio-actions" aria-label="Next actions">
    <h3>Next</h3>
    <ol>
      <li v-for="action in actions" :key="action.id">
        <p>{{ action.text }}</p>
        <p class="portfolio-quiet">{{ action.reason }}</p>
        <RouterLink
          :to="{ name: 'research', query: { industry: 'Share Market', q: action.researchPrompt } }"
        >
          Research this
        </RouterLink>
      </li>
    </ol>
  </section>
</template>
