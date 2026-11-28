<script setup>
import { computed } from 'vue';
import { ExternalLink } from '@lucide/vue';
import { safeHttpUrl } from '../../utils/safeUrl.js';

const props = defineProps({
  href: { type: String, default: '' },
  /** Visible text; defaults to “Original article”. */
  label: { type: String, default: 'Original article' },
});

const url = computed(() => safeHttpUrl(props.href));
</script>

<template>
  <a
    v-if="url"
    class="article-link"
    :href="url"
    target="_blank"
    rel="noopener noreferrer"
  >
    {{ label }}
    <ExternalLink class="ui-icon" aria-hidden="true" />
  </a>
</template>
