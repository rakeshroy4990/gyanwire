<script setup>
import { ExternalLink } from '@lucide/vue';
import { tierBadge } from '../../utils/planView.js';

defineProps({
  tools: { type: Array, default: () => [] },
});
</script>

<template>
  <ul v-if="tools.length" class="tool-rows">
    <li v-for="tool in tools" :key="tool.id || tool.name" class="tool-row">
      <component
        :is="tool.url ? 'a' : 'span'"
        class="tool-row__name"
        :href="tool.url || undefined"
        :target="tool.url ? '_blank' : undefined"
        :rel="tool.url ? 'noopener noreferrer' : undefined"
      >
        {{ tool.name || tool.id }}
        <ExternalLink v-if="tool.url" class="ui-icon" aria-hidden="true" />
      </component>
      <span class="tool-row__tier" :class="`tool-row__tier--${tierBadge(tool).tone}`">{{ tierBadge(tool).label }}</span>
      <span v-if="tool.freeLimit" class="tool-row__limit">{{ tool.freeLimit }}</span>
    </li>
  </ul>
  <p v-else class="tool-rows__empty">No tools listed for this path.</p>
</template>
