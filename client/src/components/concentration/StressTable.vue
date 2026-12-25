<script setup>
import { percent } from '../../services/concentration/format.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';

defineProps({
  stress: { type: Array, required: true },
});

const { money } = useRupeePrivacy();
</script>

<template>
  <section class="conc-section">
    <h3>Stress tests</h3>
    <p>Estimates, not forecasts. A missing input is left blank rather than filled with a guess, except the market shock, which uses a beta of 1 when a stock beta is missing.</p>
    <div v-if="stress.length" class="conc-table-wrap">
      <table class="conc-table">
        <caption class="conc-meta">Scenario, estimated impact, and method.</caption>
        <thead>
          <tr>
            <th>Scenario</th>
            <th>Impact</th>
            <th>Rupees</th>
            <th>Largest names</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in stress" :key="row.id">
            <td data-label="Scenario">
              {{ row.scenario }}
              <div class="conc-meta">{{ row.method }}</div>
            </td>
            <td data-label="Impact" :class="{ 'conc-loss': row.assessed && row.impactPct < 0 }">{{ row.assessed ? percent(row.impactPct, 1) : 'Unavailable' }}</td>
            <td data-label="Rupees" :class="{ 'conc-loss': row.assessed && row.impactPct < 0 }">{{ row.assessed ? money(row.impactRs) : '—' }}</td>
            <td data-label="Largest names">{{ row.topContributors.map((item) => item.symbol).filter(Boolean).join(', ') || '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
