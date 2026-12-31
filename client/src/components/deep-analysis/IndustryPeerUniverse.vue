<script setup>
import { computed, ref, watch } from 'vue';
const props=defineProps({universe:{type:Object,required:true}});
const expanded=ref(false);
watch(()=>props.universe.rows[0]?.symbol,()=>{expanded.value=false;});
const rows=computed(()=>expanded.value?props.universe.rows:props.universe.rows.slice(0,16));
const coverage=row=>{
  const pending=['queued','fetching','retrying','deferred'].includes(row.refreshStatus);
  if (pending) return row.dataAvailable ? 'Metrics available · Updating' : 'Fetching metrics…';
  if (row.refreshStatus==='background') return row.dataAvailable ? 'Metrics available · Background refresh' : 'Background refresh · Reopen to check';
  if (row.refreshStatus==='unavailable') return row.dataAvailable ? 'Metrics available · Refresh failed' : 'Refresh unsuccessful';
  return row.dataAvailable?'Metrics available':'No current metrics';
};
const pendingCount=computed(()=>props.universe.rows.filter(r=>['queued','fetching','retrying','deferred'].includes(r.refreshStatus)).length);
const visibleFields=computed(()=>props.universe.fields.filter(([key])=>props.universe.rows.some(row=>row.metrics[key])));
const fmt=m=>m?Number(m.value.toFixed(2)).toLocaleString('en-IN')+m.unit:'—';
</script>
<template>
  <section class="industry-universe" aria-label="Industry peer universe">
    <div class="industry-head">
      <div>
        <h4>Industry peers</h4>
        <p>{{ universe.group }} › {{ universe.industry }}<template v-if="universe.industryCode"> · {{ universe.industryCode }}</template></p>
      </div>
      <span v-if="universe.sourceUrl"><a :href="universe.sourceUrl" target="_blank" rel="noopener noreferrer">Classification source</a></span>
    </div>
    <p class="industry-count"><strong>{{ universe.directCount }} direct peers identified</strong> · {{ universe.availableCount }} with current metrics<template v-if="universe.relatedCount"> · {{ universe.relatedCount }} related</template><template v-if="universe.candidateCount"> · {{ universe.candidateCount }} unverified industry candidates</template></p>
    <p v-if="pendingCount" class="industry-note" role="status">Updating {{ pendingCount }} peer(s) in the background. Available results remain visible.</p>
    <p class="industry-note">{{ universe.source }} · Available membership, not a guarantee of complete market coverage. Missing metrics do not remove a company. Values are dated observations, not necessarily a common scoring panel. Market snapshots without a reporting period are context only.</p>
    <div class="industry-table-wrap" tabindex="0" aria-label="Industry peer metrics">
      <table>
        <thead><tr><th scope="col">Company</th><th v-for="[key,label] in visibleFields" :key="key" scope="col">{{ label }}</th><th scope="col">Coverage</th></tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.isin||row.symbol" :class="{'industry-current':row.current}">
            <th scope="row">{{ row.symbol }} <small v-if="row.exchange">{{ row.exchange }}</small><small v-if="row.current">Current stock</small><small v-else-if="row.candidate">Industry candidate · unverified</small><small v-else-if="row.related">Related · context only</small><a v-if="!row.current && row.sourceUrl" :href="row.sourceUrl" target="_blank" rel="noopener noreferrer" :aria-label="'Classification source for '+row.symbol">Source</a></th>
            <td v-for="[key] in visibleFields" :key="key" :data-label="universe.fields.find(f=>f[0]===key)[1]">
              <span :title="row.metrics[key] ? row.metrics[key].source+' · '+row.metrics[key].asOf+' · Period '+(row.metrics[key].period || 'not supplied; market snapshot') : ['queued','fetching','retrying','deferred'].includes(row.refreshStatus) ? 'Waiting for provider data' : row.refreshStatus==='unavailable' ? 'Provider refresh did not return current evidence' : 'Current evidence unavailable or metric not applicable'">{{ fmt(row.metrics[key]) }}</span>
              <small v-if="row.metrics[key]">{{ row.metrics[key].asOf }}</small>
            </td>
            <td>{{ coverage(row) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <button v-if="universe.rows.length>16" type="button" class="industry-more" :aria-expanded="expanded" @click="expanded=!expanded">{{ expanded?'Show fewer industry peers':'Show all '+(universe.rows.length-1)+' peers and candidates' }}</button>
  </section>
</template>
<style scoped>
.industry-universe{display:grid;gap:.65rem;min-width:0;padding:.8rem;border:1px solid var(--line,#8884);border-radius:.65rem}
.industry-head{display:flex;align-items:start;justify-content:space-between;gap:.7rem;flex-wrap:wrap}.industry-head h4{margin:0;font-size:1rem}.industry-head p,.industry-count,.industry-note{margin:0;font-size:.8rem;line-height:1.45}.industry-head a,.industry-note{font-size:.75rem;color:var(--ink-soft,inherit)}
.industry-table-wrap{overflow-x:auto;min-width:0}.industry-table-wrap:focus-visible{outline:2px solid var(--accent,#478a75);outline-offset:2px}table{width:100%;border-collapse:collapse;font-size:.78rem;white-space:nowrap}th,td{padding:.55rem .5rem;border-bottom:1px solid var(--line,#8884);text-align:right;vertical-align:top}th:first-child{text-align:left;position:sticky;left:0;background:var(--canvas,#161b18)}th[scope=row]{font-weight:600}small,th a{display:block;font-size:.68rem;font-weight:400;color:var(--ink-soft,inherit)}.industry-current{background:var(--canvas,#8881)}.industry-more{justify-self:start;border:1px solid var(--line,#8884);border-radius:.45rem;background:transparent;color:inherit;padding:.5rem .75rem;cursor:pointer}
@media(max-width:640px){.industry-universe{padding:.65rem}.industry-table-wrap{max-width:100%}th,td{padding:.5rem .4rem}.industry-head{flex-direction:column;gap:.25rem}}
</style>
