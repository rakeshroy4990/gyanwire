<script setup>
import AnalysisStatus from './AnalysisStatus.vue';
import {limitStatus,exposureLabel} from '../../utils/comparisonPresentation.js';
const props=defineProps({rows:Array,allocation:Object,hiddenValues:Boolean,base:Number});
const money=n=>props.hiddenValues?'•••':Number.isFinite(n)?'₹'+n.toLocaleString('en-IN',{maximumFractionDigits:2}):'Unknown';
const weight=value=>props.hiddenValues?'•••':props.base>0?(100*value/props.base).toFixed(2)+'%':'Unknown';
const status=(r,after=false)=>limitStatus(r.existing+(after?(order(r)?.amount||0):0),props.base,r.plan?.position?.maxSinglePct/100);
const order=r=>props.allocation.orders.find(o=>o.symbol===r.symbol);
</script>
<template>
<section class="split" aria-label="Allocation preview">
  <AnalysisStatus v-if="hiddenValues" status="unknown" label="Allocation values hidden"/>
  <template v-else>
  <strong><AnalysisStatus :status="allocation.spent?'info':'mixed'" :label="allocation.spent?'Invest '+money(allocation.spent):'Wait · No purchases'"/></strong>
  <p>Usable {{ money(allocation.usable) }} · Charges reserve {{ money(allocation.charges) }} · Unallocated {{ money(allocation.remaining) }}</p>
  <p>Score divided by annualised volatility, limited by first tranche, exposure, available cash and 0.1% of daily traded value. Estimates only.</p>
  <article v-for="r in rows" :key="r.symbol">
    <b>{{ r.symbol }}</b> · {{ money(order(r)?.amount || 0) }} · {{ hiddenValues?'•••':order(r)?.shares || 0 }} shares at {{ money(r.price) }}
    <div>Weight {{ weight(r.existing) }} <AnalysisStatus :status="status(r)" :label="exposureLabel(status(r))"/> → {{ weight(r.existing+(order(r)?.amount||0)) }} <AnalysisStatus :status="status(r,true)" :label="exposureLabel(status(r,true))"/></div>
    <div><AnalysisStatus status="forecast" :label="'Hypothetical 20% fall · new buys '+money((order(r)?.amount||0)*.2)"/></div>
    <small><AnalysisStatus :status="r.reasons.length?'mixed':order(r)?.amount>0?'info':'unknown'" :label="r.reasons.length?'Blocked':order(r)?.amount>0?'Preview':'No allocation'"/> {{ r.available.quote?.tradedAt }} · {{ r.reasons.join(' · ') || order(r)?.binding.join(' · ') }}</small>
  </article>
  </template>
</section>
</template>
<style scoped>.split{line-height:1.5;min-width:0}.split strong{font-size:19px}.split article{padding:12px 0;border-top:1px solid #8885}</style>
