<script setup>
import { RouterLink } from 'vue-router';
import { percent } from '../../services/concentration/format.js';

defineProps({
  candidates: { type: Array, required: true },
  newsRoute: { type: String, default: 'research' },
});

function diversifierBand(score) {
  if (score == null) return '';
  if (score >= 60) return 'conc-band--good';
  if (score >= 40) return 'conc-band--mid';
  return '';
}

const parts = [
  ['decorrelation', 'Decorrelation'],
  ['hedgeValue', 'Hedge'],
  ['valuation', 'Valuation'],
  ['earningsOutlook', 'Earnings'],
  ['trend', 'Trend'],
];
</script>

<template>
  <section class="conc-section">
    <h3>What to review adding</h3>
    <p>Sector gap worksheet, not stock selection. Diversifier scores use assumptions when observed co-movement is unavailable.</p>
    <div v-if="candidates.length" class="conc-candidates">
      <article v-for="candidate in candidates.slice(0, 5)" :key="candidate.sector" class="conc-card conc-card--gap">
        <header>
          <strong>Consider reviewing {{ candidate.sector }}</strong>
          <span class="conc-num" :class="diversifierBand(candidate.diversifier)">{{ candidate.diversifier == null || candidate.correlationBasis === 'prior' ? 'Research only' : `${candidate.diversifier}/100` }}</span>
        </header>
        <p>
          You {{ percent(candidate.yours, 1) }} · benchmark {{ percent(candidate.bench, 1) }}.
          <template v-if="candidate.tranches.length">
            Illustrative weight change {{ percent(candidate.suggestedRange.now, 1) }} to {{ percent(candidate.suggestedRange.ceiling, 1) }}; not stock selection.
          </template>
          <template v-else>{{ candidate.skipReason }}</template>
        </p>
        <ul v-if="candidate.diversifier != null && candidate.correlationBasis !== 'prior'" class="conc-bars">
          <li v-for="[key, label] in parts" :key="key">
            <span>{{ label }}</span>
            <span class="conc-track" aria-hidden="true">
              <span :style="{ width: `${candidate.breakdown[key] || 0}%` }" />
            </span>
            <span>{{ candidate.breakdown[key] == null ? '—' : candidate.breakdown[key] }}</span>
          </li>
        </ul>
        <p>Research eligible companies or funds before assigning capital; no security has been selected here.</p>

        <p v-if="candidate.tranches.length" class="conc-meta">
          Steps of {{ candidate.tranches.map((step) => percent(step.weight, 1)).join(', ') }}.
          These are hypothetical allocation steps, not timed orders. No stock rating has been established.
        </p>
        <p class="conc-meta">
          {{ candidate.correlationBasis === 'prior' ? 'Co-movement is a maintained prior, not estimated from your prices.' : 'Co-movement uses the returns on file.' }}
          <template v-if="candidate.skipped.length"> Unavailable: {{ candidate.skipped.join(', ') }}.</template>
        </p>
        <p class="conc-links">
          <RouterLink :to="{ name: newsRoute, query: { q: candidate.sector } }">Research this</RouterLink>
        </p>
      </article>
    </div>
    <p v-else>No sector gap is large enough to review.</p>
  </section>
</template>
