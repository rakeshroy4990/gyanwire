<script setup>
import { computed } from 'vue';

const props = defineProps({
  stats: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
});

const visible = computed(() => (props.stats || []).filter((item) => {
  const value = item?.value;
  return value !== null && value !== undefined && value !== '';
}));
</script>

<template>
  <div v-if="visible.length" class="kss" aria-label="Account stats">
    <template v-for="(item, index) in visible" :key="item.key || index">
      <span v-if="index > 0" class="kss__dot" aria-hidden="true">·</span>
      <span class="kss__item">
        <strong class="kss__value">{{ item.value }}</strong>
        {{ item.label }}
      </span>
    </template>
  </div>
  <div v-else-if="loading" class="kss kss--skeleton" aria-hidden="true">
    <span /><span /><span />
  </div>
</template>

<style scoped>
.kss {
  font-size: var(--kite-body-sm);
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  opacity: .85;
}
.kss__item {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
}
.kss__value {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.kss__dot {
  opacity: .55;
}
.kss--skeleton span {
  display: inline-block;
  width: 90px;
  height: 14px;
  border-radius: 4px;
  background: color-mix(in srgb, currentColor 8%, transparent);
}
@media (prefers-reduced-motion: no-preference) {
  .kss--skeleton span { animation: kss-shimmer 1.2s ease-in-out infinite; }
}
@keyframes kss-shimmer {
  0%, 100% { opacity: .5; }
  50% { opacity: 1; }
}
</style>
