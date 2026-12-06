<script setup>
import { computed } from 'vue';
import AppDialog from '../ui/AppDialog.vue';
import { percentText } from '../../services/portfolio/metrics.js';
import { formatChange } from '../../utils/mcpView.js';

const props = defineProps({
  insight: { type: Object, default: null },
  rows: { type: Array, default: () => [] },
  money: { type: Function, required: true },
});

const open = defineModel('open', { type: Boolean, default: false });

const evidence = computed(() => {
  const symbols = new Set(props.insight?.symbols || []);
  if (!symbols.size) return [];
  return props.rows.filter((row) => symbols.has(row.symbol));
});

function signed(ratio) {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  return formatChange(ratio * 100);
}
</script>

<template>
  <AppDialog
    v-model:open="open"
    title="Holdings"
    :description="insight?.text || 'Symbols, weights, and returns behind this point.'"
  >
    <div v-if="evidence.length" class="portfolio-evidence__scroll">
      <table class="portfolio-evidence">
        <caption class="sr-only">Holdings behind this point</caption>
        <thead>
          <tr>
            <th scope="col">Symbol</th>
            <th scope="col">Weight</th>
            <th scope="col">Return</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in evidence" :key="row.symbol">
            <th scope="row">{{ row.symbol }}</th>
            <td>{{ percentText(row.weight) }}</td>
            <td :class="row.returnPct > 0 ? 'is-up' : row.returnPct < 0 ? 'is-down' : ''">{{ signed(row.returnPct) }}</td>
            <td>{{ money(row.value) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else>This point is about the book as a whole, not one symbol.</p>
  </AppDialog>
</template>
