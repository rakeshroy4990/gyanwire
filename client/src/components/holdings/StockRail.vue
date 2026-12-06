<script setup>
import { callTone } from './tone.js';

defineProps({
  items: { type: Array, default: () => [] },
  active: { type: String, default: '' },
});
defineEmits(['select']);
</script>

<template>
  <div class="play-rail" role="tablist" aria-label="Holdings">
    <button
      v-for="item in items"
      :key="item.symbol"
      type="button"
      class="play-chip"
      :class="[callTone(item.call), { 'is-on': item.symbol === active }]"
      role="tab"
      :aria-selected="item.symbol === active"
      @click="$emit('select', item.symbol)"
    >
      {{ item.symbol }}
    </button>
  </div>
</template>
