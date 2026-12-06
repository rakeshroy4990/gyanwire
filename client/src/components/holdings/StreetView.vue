<script setup>
import { computed } from 'vue';
import { consensusCounts } from '../../utils/mcpView.js';
import { stanceTone } from './tone.js';

const props = defineProps({
  published: { type: Object, default: null },
});

const counts = computed(() => consensusCounts(props.published?.ratings));
const total = computed(() => counts.value.reduce((sum, row) => sum + row.count, 0));
const sell = computed(() => counts.value
  .filter((row) => /sell|underperform/i.test(row.name))
  .reduce((sum, row) => sum + row.count, 0));

function width(count) {
  if (!total.value) return '0%';
  return `${Math.round((count / total.value) * 100)}%`;
}
</script>

<template>
  <div v-if="counts.length">
    <div class="play-bar" aria-hidden="true">
      <span
        v-for="row in counts"
        :key="row.name"
        :class="stanceTone(row.name)"
        :style="{ width: width(row.count) }"
        :title="`${row.name} ${row.count}`"
      />
    </div>
    <p v-for="row in counts" :key="`${row.name}-n`" :class="stanceTone(row.name)">{{ row.name }} {{ row.count }}</p>
    <p v-if="sell === 0">Every published rating is on the buy side. That skew is a caution, not extra confidence.</p>
    <p v-if="published?.median || published?.target">
      Published low {{ published.low || '—' }}, mean {{ published.target || '—' }}, median {{ published.median || '—' }}.
      These figures are not the fair-value band.
    </p>
  </div>
  <p v-else>Street distribution not assessed.</p>
</template>
