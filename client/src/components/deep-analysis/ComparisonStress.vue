<script setup>
import AnalysisStatus from './AnalysisStatus.vue';
import {limitStatus,exposureLabel,scenarioStatus} from '../../utils/comparisonPresentation.js';
import {computed} from 'vue';
import {stress} from '../../utils/comparisonRisk.js';
const props=defineProps({risk:Object,orders:Array,hiddenValues:Boolean,partial:Boolean,base:Number});
const scenarios=computed(()=>stress(props.risk,props.orders));
const money=n=>props.hiddenValues?'•••':'₹'+n.toLocaleString('en-IN',{maximumFractionDigits:2});
</script>
<template>
<details class="stress" open>
  <summary>Risk scenarios · {{ partial?'Selected basket only':'Portfolio' }}</summary>
  <AnalysisStatus v-if="hiddenValues" status="unknown" label="Personal risk values hidden"/>
  <template v-else>
  <p>Estimated loss now → after purchases. A negative loss means a gain. Actual losses can be larger.</p>
  <p v-for="s in scenarios" :key="s.label"><AnalysisStatus :status="scenarioStatus(s.label)" :label="s.label"/> · {{ money(s.before) }} → {{ money(s.after) }}
    <small v-if="s.largest?.after>0"> · Largest loss {{ s.largest.symbol }} {{ money(s.largest.after) }}</small></p>
  <p v-if="!scenarios.some(s=>s.label.startsWith('Worst'))"><AnalysisStatus status="unknown" label="Common month unavailable"/></p>
  <p v-if="!scenarios.some(s=>s.label.startsWith('Separate'))"><AnalysisStatus status="unknown" label="Combined drawdown unavailable"/></p>
  <details><summary>Exposure limits and correlations · {{ risk.dates.length }} shared sessions</summary>
    <p v-for="g in risk.groups" :key="g.label">{{ g.label }} · <AnalysisStatus :status="limitStatus(g.current,base,g.limit)" :label="exposureLabel(limitStatus(g.current,base,g.limit))"/> · {{ g.limit*100 }}% ceiling · {{ money(g.current) }} held · {{ money(g.room) }} room</p>
    <p v-for="pair in risk.pairs" :key="pair.a+':'+pair.b">{{ pair.a }} / {{ pair.b }} · <AnalysisStatus :status="pair.rho>=.75?'weak':'info'" :label="pair.rho.toFixed(2)+(pair.rho>=.75?' · Shared cap':'')"/></p>
  </details>
  </template>
</details>
</template>
<style scoped>.stress{border:1px solid #8885;border-radius:12px;padding:12px}summary{cursor:pointer}p{margin:9px 0}</style>
