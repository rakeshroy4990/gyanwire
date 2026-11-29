<script setup>
import { computed } from 'vue';
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';
import { SlidersHorizontal } from '@lucide/vue';
import NewsFilterBar from './NewsFilterBar.vue';
import { DEFAULT_BROWSE } from '../../services/news.service.js';

const SORT_LABELS = {
  top: 'Top stories',
  popular: 'Most covered',
  business: 'Best for business',
  newest: 'Newest',
};
const WINDOW_LABELS = { 1: '24h', 7: '7 days', 30: '30 days' };

const props = defineProps({
  modelValue: { type: Object, required: true },
  defaults: { type: Object, default: () => DEFAULT_BROWSE },
  categories: { type: Array, default: () => [] },
  selectedCategories: { type: Array, default: () => [] },
  disabled: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'update:selectedCategories', 'reset']);

const activeCount = computed(() => {
  const b = props.modelValue || {};
  const d = props.defaults || {};
  let n = 0;
  if (b.sort && b.sort !== d.sort) n += 1;
  if (b.windowDays && b.windowDays !== d.windowDays) n += 1;
  if (b.businessOnly) n += 1;
  if (b.mustKnow) n += 1;
  n += (b.signals || []).length;
  n += props.selectedCategories.length;
  return n;
});

const summary = computed(() => {
  const b = props.modelValue || {};
  return [SORT_LABELS[b.sort], WINDOW_LABELS[b.windowDays]].filter(Boolean).join(' · ');
});
</script>

<template>
  <div class="news-filters">
    <PopoverRoot>
      <PopoverTrigger class="btn btn--ghost news-filters__trigger" :disabled="disabled">
        <SlidersHorizontal class="ui-icon" aria-hidden="true" />
        <span>Filters</span>
        <span v-if="activeCount" class="news-filters__count" :aria-label="`${activeCount} active`">{{ activeCount }}</span>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent class="ui-popover news-filters__panel" align="start" :side-offset="6" :collision-padding="12">
          <NewsFilterBar
            :model-value="modelValue"
            :defaults="defaults"
            :categories="categories"
            :selected-categories="selectedCategories"
            :disabled="disabled"
            @update:model-value="emit('update:modelValue', $event)"
            @update:selected-categories="emit('update:selectedCategories', $event)"
            @reset="emit('reset')"
          />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
    <span v-if="summary" class="news-filters__summary">{{ summary }}</span>
    <button v-if="activeCount" type="button" class="result__textbtn" :disabled="disabled" @click="emit('reset')">Clear</button>
  </div>
</template>
