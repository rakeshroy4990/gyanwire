<script setup>
import { computed } from 'vue';
import { percentText, rupeeWhole } from '../../services/portfolio/metrics.js';

const props = defineProps({
  extras: { type: Object, required: true },
  money: { type: Function, required: true },
  rupees: { type: Function, required: true },
});

const stress = computed(() => props.extras.stress);
const dividend = computed(() => props.extras.dividendEstimate);
const since = computed(() => props.extras.sinceVisit);

const stressText = computed(() => {
  if (!stress.value) return '';
  const skipped = stress.value.skipped
    ? ` ${stress.value.skipped} ${stress.value.skipped === 1 ? 'holding had' : 'holdings had'} no beta and ${stress.value.skipped === 1 ? 'was' : 'were'} left out.`
    : '';
  return `A 10% market drop would take about ${rupeeWhole(stress.value.loss)} off this book (${percentText(stress.value.pct)}).${skipped}`;
});

const sinceText = computed(() => {
  const visit = since.value;
  if (!visit) return '';
  if (visit.kind === 'first') return 'First visit. Changes will show from your next visit.';
  if (visit.kind !== 'delta') return '';
  const parts = [];
  if (visit.delta) {
    const sign = visit.delta > 0 ? '+' : '−';
    parts.push(`${sign}${rupeeWhole(Math.abs(visit.delta))}`);
  }
  if (visit.scoringUpdated) parts.push('Scoring updated');
  else if (visit.scoreDelta) {
    const sign = visit.scoreDelta > 0 ? '+' : '';
    parts.push(`score ${sign}${visit.scoreDelta}`);
  }
  if (visit.added?.length) parts.push(`added ${visit.added.join(', ')}`);
  if (visit.removed?.length) parts.push(`removed ${visit.removed.join(', ')}`);
  return parts.join('. ');
});
</script>

<template>
  <div v-if="extras.personality || stress || dividend || extras.newsCount || extras.events.length || since" class="portfolio-extras">
    <article v-if="extras.personality">
      <h3>Style</h3>
      <p class="portfolio-extra__title">{{ extras.personality.label }}</p>
      <p v-if="extras.personalityGap">{{ extras.personalityGap.why }} {{ extras.personalityGap.conditionToLeave }}</p>
      <p v-else>{{ extras.personality.note }}</p>
    </article>
    <article v-if="stress">
      <h3>Stress</h3>
      <p>{{ rupees(stressText) }}</p>
    </article>
    <article v-if="dividend && dividend.yearly > 0">
      <h3>Dividends</h3>
      <p>
        About {{ money(dividend.yearly) }} a year from yields on file.
        <template v-if="dividend.skipped"> We could not find a dividend for {{ dividend.skipped }} {{ dividend.skipped === 1 ? 'holding' : 'holdings' }}.</template>
      </p>
    </article>
    <article v-if="extras.newsCount > 0">
      <h3>News</h3>
      <p>{{ extras.newsCount }} {{ extras.newsCount === 1 ? 'item touches' : 'items touch' }} your holdings.</p>
      <ul>
        <li v-for="item in extras.headlines" :key="item.title">{{ item.title }}</li>
      </ul>
    </article>
    <article v-if="extras.events.length">
      <h3>This week</h3>
      <ul>
        <li v-for="event in extras.events" :key="`${event.symbol}-${event.date}-${event.kind}`">
          {{ event.symbol }} · {{ event.label }} · {{ event.date }}
        </li>
      </ul>
    </article>
    <article v-if="sinceText">
      <h3>Since last visit</h3>
      <p>{{ rupees(sinceText) }}</p>
    </article>
  </div>
</template>
