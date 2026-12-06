<script setup>
defineProps({
  settings: { type: Object, required: true },
  log: { type: Object, required: true },
  notAssessed: { type: Array, required: true },
});

const emit = defineEmits(['update']);

function patch(key, event) {
  const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
  emit('update', { [key]: value });
}
</script>

<template>
  <section class="conc-settings">
    <details>
      <summary>Settings and method</summary>
      <form class="conc-fields" @submit.prevent>
        <label>
          Benchmark
          <select :value="settings.benchmark || 'nifty500'" @change="patch('benchmark', $event)">
            <option value="nifty500">Nifty 500</option>
            <option value="nifty50">Nifty 50</option>
          </select>
        </label>
        <label>
          Risk profile
          <select :value="settings.riskProfile || 'balanced'" @change="patch('riskProfile', $event)">
            <option value="conservative">Conservative · tilt ±3 pp</option>
            <option value="balanced">Balanced · tilt ±5 pp</option>
            <option value="aggressive">Aggressive · tilt ±8 pp</option>
          </select>
        </label>
        <label>
          Market regime
          <select :value="settings.regime || 'normal'" @change="patch('regime', $event)">
            <option value="normal">Normal</option>
            <option value="red">Weak · pause new tranches</option>
          </select>
        </label>
        <label class="conc-check">
          <input type="checkbox" :checked="Boolean(settings.alerts)" @change="patch('alerts', $event)">
          Show watch items on this page
        </label>
      </form>
      <p>Name cap is 10%, and 12% for a stock that is at least 5% of the chosen benchmark. Sector limits rise with the benchmark weight and stop at the profile cap. Benchmark weights are the NSE factsheet dated {{ log.asOf }}.</p>
      <p>{{ log.tax.note }}</p>
      <p v-if="notAssessed.length">Not assessed: {{ notAssessed.join('; ') }}.</p>
    </details>
  </section>
</template>
