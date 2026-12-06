<script setup>
import { formatChange } from '../../utils/mcpView.js';

defineProps({
  lines: { type: Array, default: () => [] },
  money: { type: Function, required: true },
});

const SIGNED = new Set(['pnl', 'pnlPct', 'dayChange', 'dayChangePct']);

function shown(line) {
  if (line.kind === 'money') return line.value;
  if (line.kind === 'count') return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(line.value);
  if (line.key === 'dayChangePct') {
    const body = new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay: 'exceptZero',
    }).format(line.value * 100);
    return `${body}%`;
  }
  return formatChange(line.value * 100);
}

function tone(line) {
  if (!SIGNED.has(line.key) || !Number.isFinite(line.value) || line.value === 0) return '';
  return line.value > 0 ? 'is-up' : 'is-down';
}
</script>

<template>
  <dl v-if="lines.length" class="portfolio-stats">
    <div v-for="line in lines" :key="line.key">
      <dt>{{ line.label }}</dt>
      <dd :class="tone(line)">{{ line.kind === 'money' ? money(shown(line)) : shown(line) }}</dd>
    </div>
  </dl>
</template>
