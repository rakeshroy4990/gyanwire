<script setup>
import { computed, useId } from 'vue';
import { DEFAULT_BROWSE, SIGNAL_TYPES } from '../../services/news.service.js';
import { isDefaultBrowse } from '../../services/newsBrowseQuery.js';

const props = defineProps({
  modelValue: { type: Object, required: true },
  /** Must-know and browse both default to 7 days. */
  defaults: { type: Object, default: () => DEFAULT_BROWSE },
  /** Optional category multi-select (must-know page). */
  categories: { type: Array, default: () => [] },
  selectedCategories: { type: Array, default: () => [] },
  disabled: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'update:selectedCategories', 'reset']);

const id = useId();

const SORT_OPTIONS = [
  { value: 'top', label: 'Top stories' },
  { value: 'popular', label: 'Most covered' },
  { value: 'business', label: 'Best for business' },
  { value: 'newest', label: 'Newest' },
];

const WINDOW_OPTIONS = [
  { value: 1, label: '24h' },
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
];

const SIGNAL_LABELS = {
  launch: 'Launch',
  funding: 'Funding',
  approval: 'Approval',
  regulation: 'Regulation',
  pricing: 'Price',
  shortage: 'Shortage',
  research: 'Research',
  opinion: 'Opinion',
};

const showClear = computed(() => !isDefaultBrowse(props.modelValue, props.defaults)
  || props.selectedCategories.length > 0);

function update(patch) {
  emit('update:modelValue', { ...props.modelValue, ...patch });
}

function toggleSignal(signal) {
  const current = props.modelValue.signals || [];
  const next = current.includes(signal) ? current.filter((s) => s !== signal) : [...current, signal];
  update({ signals: next });
}

function toggleCategory(name) {
  const current = props.selectedCategories;
  const next = current.includes(name) ? current.filter((c) => c !== name) : [...current, name];
  emit('update:selectedCategories', next);
}
</script>

<template>
  <div class="news-filter" role="group" aria-label="Sort and filter news">
    <div class="news-filter__row">
      <label class="news-filter__sort" :for="`${id}-sort`">
        <span class="industry-label">Sort</span>
        <select
          :id="`${id}-sort`"
          class="news-filter__select"
          :value="modelValue.sort"
          :disabled="disabled"
          @change="update({ sort: $event.target.value })"
        >
          <option v-for="option in SORT_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>

      <div class="news-filter__group">
        <span :id="`${id}-window`" class="industry-label">Time</span>
        <div class="topics topics--subs" role="group" :aria-labelledby="`${id}-window`">
          <button
            v-for="option in WINDOW_OPTIONS"
            :key="option.value"
            type="button"
            class="category"
            :class="{ 'is-active': modelValue.windowDays === option.value }"
            :aria-pressed="modelValue.windowDays === option.value"
            :disabled="disabled"
            @click="update({ windowDays: option.value })"
          >{{ option.label }}</button>
        </div>
      </div>

      <button
        type="button"
        class="category news-filter__toggle"
        :class="{ 'is-active': modelValue.mustKnow }"
        :aria-pressed="modelValue.mustKnow"
        :disabled="disabled"
        @click="update({ mustKnow: !modelValue.mustKnow })"
      >Must-know</button>

      <button
        type="button"
        class="category news-filter__toggle"
        :class="{ 'is-active': modelValue.businessOnly }"
        :aria-pressed="modelValue.businessOnly"
        :disabled="disabled"
        @click="update({ businessOnly: !modelValue.businessOnly })"
      >Business-ready only</button>

      <button
        v-if="showClear"
        type="button"
        class="result__textbtn news-filter__clear"
        :disabled="disabled"
        @click="emit('reset')"
      >Clear filters</button>
    </div>

    <div class="news-filter__group">
      <span :id="`${id}-signal`" class="industry-label">Signal</span>
      <div class="topics topics--subs" role="group" :aria-labelledby="`${id}-signal`">
        <button
          v-for="signal in SIGNAL_TYPES"
          :key="signal"
          type="button"
          class="category"
          :class="{ 'is-active': (modelValue.signals || []).includes(signal) }"
          :aria-pressed="(modelValue.signals || []).includes(signal)"
          :disabled="disabled"
          @click="toggleSignal(signal)"
        >{{ SIGNAL_LABELS[signal] || signal }}</button>
      </div>
    </div>

    <div v-if="categories.length" class="news-filter__group">
      <span :id="`${id}-category`" class="industry-label">Category</span>
      <div class="topics topics--subs" role="group" :aria-labelledby="`${id}-category`">
        <button
          type="button"
          class="category"
          :class="{ 'is-active': selectedCategories.length === 0 }"
          :aria-pressed="selectedCategories.length === 0"
          :disabled="disabled"
          @click="emit('update:selectedCategories', [])"
        >All</button>
        <button
          v-for="name in categories"
          :key="name"
          type="button"
          class="category"
          :class="{ 'is-active': selectedCategories.includes(name) }"
          :aria-pressed="selectedCategories.includes(name)"
          :disabled="disabled"
          @click="toggleCategory(name)"
        >{{ name }}</button>
      </div>
    </div>
  </div>
</template>
