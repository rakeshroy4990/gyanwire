<script setup>
import { computed } from 'vue';
import { correlationMatrix } from '../../services/strategy/metrics.js';

const props = defineProps({
  positions: { type: Array, default: () => [] },
  portfolioValue: { type: Number, default: 0 },
  returns: { type: Object, default: null },
});

const share = computed(() => {
  if (!(props.portfolioValue > 0)) return null;
  const top = props.positions.reduce((sum, row) => sum + (row.value || 0), 0);
  return top / props.portfolioValue;
});

const sectors = computed(() => {
  const map = {};
  for (const row of props.positions) {
    if (!row.sector) continue;
    map[row.sector] = (map[row.sector] || 0) + 1;
  }
  return Object.entries(map).filter(([, count]) => count > 1);
});

const heat = computed(() => (
  props.returns ? correlationMatrix(props.returns) : null
));

function percent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function heatTone(value) {
  if (value == null || !Number.isFinite(value)) return '';
  if (value >= 0.6) return 'is-trim';
  if (value >= 0.3) return 'is-hold';
  return 'is-add';
}
</script>

<template>
  <div class="play-strip">
    <p v-if="share != null" :class="share >= 0.7 ? 'is-trim' : (share >= 0.5 ? 'is-hold' : 'is-add')">The five largest are {{ percent(share) }} of the book.</p>
    <p v-if="sectors.length">
      Shared sectors:
      <span v-for="[name, count] in sectors" :key="name">{{ name }} ({{ count }})</span>
    </p>
    <p v-else>No sector overlap in these five, or the sectors were not assessed.</p>
    <table v-if="heat" class="play-heat">
      <caption class="sr-only">Correlation of the five largest holdings</caption>
      <thead>
        <tr>
          <th scope="col"></th>
          <th v-for="symbol in heat.symbols" :key="symbol" scope="col">{{ symbol }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="left in heat.symbols" :key="left">
          <th scope="row">{{ left }}</th>
          <td v-for="right in heat.symbols" :key="right" :class="heatTone(heat.grid[left][right])">{{ heat.grid[left][right]?.toFixed(2) ?? '—' }}</td>
        </tr>
      </tbody>
    </table>
    <p v-else>Correlation not assessed.</p>
  </div>
</template>
