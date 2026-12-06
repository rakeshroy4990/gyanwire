<script setup>
import { computed } from 'vue';
import { countLabel, percent } from '../../services/concentration/format.js';

const props = defineProps({
  view: { type: Object, required: true },
});

const tone = computed(() => {
  const grade = props.view.score.grade;
  if (grade === 'Well diversified') return 'good';
  if (grade === 'Reasonable, some tilts') return 'mixed';
  if (!grade) return 'withheld';
  return 'caution';
});

function band(score) {
  if (score == null) return '';
  if (score >= 80) return 'conc-band--good';
  if (score >= 60) return 'conc-band--mid';
  return 'conc-band--low';
}

const bets = computed(() => {
  const row = props.view.trueBets;
  if (!row.holdings) return '';
  if (row.basis === 'risk') {
    return `True number of bets: ~${Math.round(row.effective)} (out of ${row.holdings} stocks).`;
  }
  return `Effective names: ~${countLabel(row.effective)} (out of ${row.holdings} stocks). Risk clusters need price history.`;
});
</script>

<template>
  <header id="lens-names" class="conc-banner" :class="`is-${tone}`">
    <p class="disclaimer">Informational only. Not investment advice.</p>
    <div class="conc-banner__top">
      <p class="conc-score">
        <span class="conc-kicker">Diversification</span>
        <strong :class="band(view.score.total)">{{ view.score.grade ? view.score.total : '—' }}</strong>
        <span>{{ view.score.grade || 'Grade withheld' }}</span>
      </p>
      <h3>{{ view.headline }}</h3>
    </div>
    <p v-if="bets" class="conc-bets">{{ bets }}</p>
    <ul v-if="view.lenses.names.flags.length" class="conc-chips" aria-label="Names above the cap">
      <li v-for="flag in view.lenses.names.flags" :key="flag.symbol" class="conc-chip--over">
        {{ flag.symbol }} {{ percent(flag.weight) }} · cap {{ percent(flag.cap) }}
      </li>
    </ul>
    <ul class="conc-chips" aria-label="Book markers">
      <li :class="view.coverage.pct < 0.9 ? 'conc-chip--over' : 'conc-chip--ok'">Coverage {{ percent(view.coverage.pct) }}</li>
      <li>{{ view.log.benchmark }} · {{ view.log.asOf }}</li>
      <li>{{ view.log.riskProfile }}</li>
    </ul>
    <details v-if="view.score.pillars.length" class="portfolio-score">
      <summary>How this score is calculated</summary>
      <ol>
        <li v-for="pillar in view.score.pillars" :key="pillar.key">
          <div class="portfolio-score__row">
            <span>{{ pillar.label }}</span>
            <span class="portfolio-score__track" aria-hidden="true">
              <span :class="band(pillar.score)" :style="{ width: `${Math.max(0, Math.min(100, pillar.score))}%` }" />
            </span>
            <span class="portfolio-score__num">{{ pillar.score }}</span>
          </div>
          <p>{{ pillar.note }} Weight {{ pillar.weight }} of 100.</p>
        </li>
      </ol>
      <p v-if="!view.score.graded">The grade is withheld because sector coverage is under 90%. The pillar scores are indicative.</p>
      <p v-else>A missing input is left out and the other weights are rescaled.</p>
    </details>
  </header>
</template>
