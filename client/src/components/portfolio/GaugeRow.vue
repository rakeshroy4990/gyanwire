<script setup>
import { percentText } from '../../services/portfolio/metrics.js';

defineProps({
  gauges: { type: Array, default: () => [] },
});

defineEmits(['open']);

function width(gauge) {
  if (gauge.value == null || !gauge.limit) return 0;
  return Math.max(0, Math.min(100, (gauge.value / (gauge.limit * 1.4)) * 100));
}

function tick(gauge) {
  if (!gauge.limit) return 70;
  return Math.max(0, Math.min(100, (gauge.target / (gauge.limit * 1.4)) * 100));
}

function statusWord(status) {
  if (status === 'good') return 'Good';
  if (status === 'attention') return 'Needs attention';
  return 'Ok';
}
</script>

<template>
  <section v-if="gauges.length" class="portfolio-gauges" aria-label="Concentration">
    <article v-for="gauge in gauges" :key="gauge.id" class="portfolio-gauge">
      <header>
        <h3>{{ gauge.label }}</h3>
        <p class="portfolio-flag" :class="gauge.status === 'attention' ? 'is-caution' : gauge.status === 'good' ? 'is-good' : 'is-mixed'">
          {{ statusWord(gauge.status) }}
        </p>
      </header>
      <p class="portfolio-gauge__value">{{ gauge.display }}</p>
      <div class="portfolio-score__track" aria-hidden="true">
        <span :class="gauge.status === 'attention' ? 'is-caution' : gauge.status === 'good' ? 'is-good' : 'is-mixed'" :style="{ width: `${width(gauge)}%` }" />
        <i class="portfolio-gauge__tick" :style="{ left: `${tick(gauge)}%` }" />
      </div>
      <p>{{ gauge.plain }} Target {{ gauge.unit === 'count' ? gauge.target : percentText(gauge.target) }}.</p>
      <p v-if="gauge.pointsAtStake">
        {{ gauge.pointsAtStake }} {{ gauge.pointsAtStake === 1 ? 'point' : 'points' }} on the table.
        <button v-if="gauge.fixId" type="button" @click="$emit('open', gauge.fixId)">See the step</button>
      </p>
    </article>
  </section>
</template>
