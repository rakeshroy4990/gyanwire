<script setup>
import AnalysisStatus from './AnalysisStatus.vue';
defineProps({risk:{type:Object,required:true}});
</script>
<template>
  <section class="position-risk" aria-label="Portfolio exposure and downside" :data-da-status="risk.status">
    <div class="risk-heading"><strong>Portfolio exposure</strong><AnalysisStatus :status="risk.status" :label="risk.label"/></div>
    <p v-if="risk.hidden">Show portfolio values to review your exposure and downside.</p>
    <template v-else>
      <div class="risk-metrics">
        <div v-if="risk.value"><small>Current position</small><strong>{{ risk.value }}</strong></div>
        <div><small>Portfolio weight</small><strong>{{ risk.weight || 'Unavailable' }}</strong></div>
        <div><small>Configured limit<span v-if="risk.profile"> · {{ risk.profile }}</span></small><strong>{{ risk.cap || 'Unavailable' }}</strong></div>
        <div v-if="risk.status==='critical'"><small>Above limit</small><strong>{{ risk.excess }} · {{ risk.excessValue }}</strong></div>
        <div v-if="risk.pnl"><small>Current unrealised P&amp;L</small><AnalysisStatus :status="risk.pnl.status" :label="risk.pnl.amount+' ('+risk.pnl.pct+')'"/></div>
      </div>
      <p v-if="risk.weight" class="risk-note">Current quote × held quantity divided by portfolio value used by the plan. Limit follows your selected risk profile.</p>
      <p v-else class="risk-note">A verified holding, current quote, portfolio value and configured limit are required to assess concentration.</p>
      <details v-if="risk.scenarios.length">
        <summary>What could I lose? · 5–50% hypothetical price declines</summary>
        <div class="scenario-note">Illustrative price shocks from the current position value, before taxes and costs. These are neither forecasts nor maximum possible losses.</div>
        <table aria-label="Hypothetical downside scenarios">
          <thead><tr><th>Price fall</th><th>Position change</th><th>Remaining value</th></tr></thead>
          <tbody><tr v-for="scenario in risk.scenarios" :key="scenario.drop">
            <td>{{ scenario.drop }}</td><td><AnalysisStatus :status="scenario.status" :label="scenario.loss"/></td><td>{{ scenario.remaining }}</td>
          </tr></tbody>
        </table>
        <p v-if="risk.historical" class="scenario-note"><strong>Historical drawdown scenario</strong> · {{ risk.historical.drawdown }} would imply {{ risk.historical.impact }} at today's holding size. This is a separate illustration.</p>
      </details>
      <p v-else class="risk-note">Downside scenarios unavailable without a current quote.</p>
    </template>
  </section>
</template>
<style scoped>
.position-risk{border:1px solid var(--line);border-inline-start:3px solid var(--da-signal,var(--da-unknown));border-radius:10px;padding:10px;margin:8px 0;font-size:13px;min-width:0;overflow-wrap:anywhere}
.risk-heading{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}
.risk-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));gap:8px;margin:8px 0}
.risk-metrics>div{display:flex;flex-direction:column;gap:3px;min-width:0}.risk-metrics small,.scenario-note,.risk-note{font-size:12px;color:var(--ink-soft,currentColor)}
summary{cursor:pointer;text-decoration:underline;text-underline-offset:3px;padding:7px 0}table{width:100%;border-collapse:collapse;font-size:12px;text-align:left;table-layout:fixed}th,td{padding:6px 3px;border-bottom:1px solid var(--line);overflow-wrap:anywhere}td:last-child,th:last-child{text-align:right}
</style>
