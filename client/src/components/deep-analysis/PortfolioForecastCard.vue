<script setup>
import AnalysisStatus from './AnalysisStatus.vue';
import { forecastStatus } from '../../utils/deepAnalysisWorkspaceStatus.js';
defineProps({forecast:{type:Object,required:true},loading:Boolean,hidden:Boolean,pctLabel:String,currentLabel:String,forecastLabel:String,showUnavailable:Boolean});
</script>
<template>
  <aside
        v-if="loading || forecast.ready || showUnavailable"
        class="deep-analysis__forecast"
        aria-label="Portfolio 1Y forecast"
      >
        <p class="deep-analysis__forecast-label">Portfolio 1Y forecast</p>
        <p v-if="loading && !forecast.ready" class="deep-analysis__forecast-wait" role="status">
          Reading published targets for your holdings…
        </p>
        <template v-else-if="forecast.ready">
          <strong class="deep-analysis__forecast-pct"><AnalysisStatus :status="forecastStatus(forecast.changePct,hidden)" :label="hidden?'Forecast values hidden':pctLabel+' · Projection'"/></strong>
          <AnalysisStatus v-if="!hidden && forecast.changePct<0" status="weak" label="Projected downside"/>
          <p class="deep-analysis__forecast-values">
            {{ currentLabel }}
            <span aria-hidden="true">→</span>
            {{ forecastLabel }}
          </p>
          <p class="deep-analysis__forecast-note">
            Based on {{ forecast.coveredCount }} of {{ forecast.totalCount }} stocks
            <template v-if="!hidden">that make up {{ forecast.coveredWeightPct.toFixed(2) }}% of your portfolio.</template> Uncovered holdings are carried forward unchanged. Price-only scenario, not a prediction.
          </p>
        </template>
        <p v-else class="deep-analysis__forecast-note" role="status">Not enough eligible published analyst targets for a portfolio forecast.</p>
      </aside>
</template>
<style scoped>
.deep-analysis__forecast {
  min-width: min(100%, 16.5rem);
  padding: 0.85rem 1rem;
  border-radius: var(--radius, 12px);
  border: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.deep-analysis__forecast-label,
.deep-analysis__forecast-note,
.deep-analysis__forecast-wait {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.82rem;
}

.deep-analysis__forecast-label {
  text-transform: uppercase;
  letter-spacing: 0.06em;
  font-weight: 700;
  color: var(--accent-text);
}

.deep-analysis__forecast-pct {
  font-size: 1.45rem;
  color: var(--good);
  letter-spacing: -0.02em;
}

.deep-analysis__forecast-pct--down {
  color: var(--danger);
}

.deep-analysis__forecast-values {
  margin: 0;
  font-weight: 650;
}

</style>
