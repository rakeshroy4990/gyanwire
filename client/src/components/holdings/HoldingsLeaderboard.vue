<script setup>
import { callTone, confidenceTone, scoreTone, signedTone } from './tone.js';

defineProps({
  rows: { type: Array, default: () => [] },
  money: { type: Function, required: true },
});
defineEmits(['select']);

function percent(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

function pnl(position) {
  if (position?.pnlPct == null) return '—';
  const sign = position.pnlPct > 0 ? '+' : '';
  return `${sign}${position.pnlPct.toFixed(1)}%`;
}
</script>

<template>
  <div class="play-scroll">
    <table class="play-table">
      <caption class="sr-only">Five largest holdings</caption>
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col" class="num">Weight</th>
          <th scope="col" class="num">Risk share</th>
          <th scope="col" class="num">P&amp;L</th>
          <th scope="col" class="num">Score</th>
          <th scope="col">Call</th>
          <th scope="col">Confidence</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.playbook.symbol"
          class="play-row"
          tabindex="0"
          @click="$emit('select', row.playbook.symbol)"
          @keydown.enter="$emit('select', row.playbook.symbol)"
        >
          <th scope="row">{{ row.position.name }} <span class="play-quiet">{{ row.playbook.symbol }}</span></th>
          <td class="num" :class="row.playbook.weight > row.playbook.thresholds.W_CAP ? 'is-trim' : ''">{{ percent(row.playbook.weight) }}</td>
          <td class="num" :class="row.playbook.detail.riskShare > row.playbook.thresholds.RISK_SHARE_CAP ? 'is-trim' : ''">{{ percent(row.playbook.detail.riskShare) }}</td>
          <td class="num" :class="signedTone(row.position.pnlPct)">{{ pnl(row.position) }}</td>
          <td class="num" :class="scoreTone(row.playbook.score)">{{ row.playbook.score ?? '—' }}</td>
          <td><span class="play-call" :class="callTone(row.playbook.call)">{{ row.playbook.label }}</span></td>
          <td :class="confidenceTone(row.playbook.confidence)">{{ row.playbook.confidence }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
