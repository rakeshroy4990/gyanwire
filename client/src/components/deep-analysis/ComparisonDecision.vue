<script setup>
import AnalysisStatus from './AnalysisStatus.vue';
import {ratingStatus} from '../../utils/deepAnalysisStatus.js';
import {computed} from 'vue';
import {chooseOne} from '../../utils/stockComparison.js';
const props=defineProps({rows:Array,allocation:Object,hiddenValues:Boolean});
const result=computed(()=>chooseOne(props.rows));
const best=computed(()=>result.value.winner);
const money=v=>props.hiddenValues?'•••':'₹'+v.toLocaleString('en-IN',{maximumFractionDigits:2});
</script>
<template>
<section aria-label="Purchase decision" class="answer">
  <AnalysisStatus v-if="hiddenValues" status="unknown" label="Personal decision hidden"/>
  <template v-else>
  <strong v-if="result.tied.length"><AnalysisStatus status="mixed" :label="'Tie · '+result.tied.map(r=>r.symbol).join(' and ')"/></strong>
  <template v-else-if="best">
    <strong><AnalysisStatus :status="result.close?'mixed':'info'" :label="'Best fit for new money · '+best.symbol+(result.close?' · Close call':'')"/></strong>
    <p><AnalysisStatus :status="ratingStatus(best.score)" :label="best.score+'/100'"/> with {{ best.evidence.coverageUsed }} verified checks. Within the buy range at {{ money(best.price) }}. Limit before charges {{ money(best.room) }}.</p>
    <p>{{ hiddenValues?'•••':allocation.orders[0]?.shares }} shares · {{ money(allocation.spent) }} invested · {{ money(allocation.remaining) }} unallocated · {{ money(allocation.charges) }} reserved</p>
    <p>⚠ Observed drawdown {{ best.drawdown }}%. Reconsider above {{ money(best.plan.priceZones.buyRangeHigh) }} or if evidence changes.</p>
    <p v-if="result.second">Runner-up · {{ result.second.symbol }} · {{ result.second.score }}/100 · {{ best.score-result.second.score }} points behind</p>
    <p v-else>Only one eligible stock.</p>
  </template>
  <strong v-else><AnalysisStatus status="mixed" label="Wait · No eligible purchase"/></strong>
  <p v-if="rows[0]?.rank">Highest rated · {{ rows.filter(r=>r.rank===1).map(r=>r.symbol).join(' and ') }} · {{ rows[0].score }}/100</p>
  <details open><summary>Purchase checks</summary>
    <p v-for="r in rows" :key="r.symbol"><b>{{ r.symbol }}</b> · <AnalysisStatus :status="r.reasons.length?'mixed':'info'" :label="r.reasons.length?'Blocked':'Eligible'"/> {{ r.reasons.join(' · ') }}
      <small v-if="r.available.quote"> · Quote {{ r.available.quote.tradedAt }}</small></p>
  </details>
  </template>
</section>
</template>
<style scoped>.answer{background:var(--canvas-lift);border:1px solid var(--line);border-radius:14px;padding:16px;line-height:1.45}.answer strong{font-size:18px}p{margin:8px 0}summary{cursor:pointer}</style>
