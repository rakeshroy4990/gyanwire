<script setup>
import DisclosureEnd from './DisclosureEnd.vue';
import { computed } from 'vue';
import AnalysisStatus from './AnalysisStatus.vue';
import {ratingStatus} from '../../utils/deepAnalysisStatus.js';
import {directionStatus} from '../../utils/deepAnalysisDetailStatus.js';
import { growthBand } from '../../utils/deepAnalysisSummary.js';
const props = defineProps({ growth: { type: Object, default: null } });
const pct = value => value == null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
const score = value => value == null ? '—' : value.toFixed(1);
const band = computed(() => growthBand(props.growth?.score));
const lender = computed(() => ['bank', 'nbfc', 'insurer'].includes(props.growth?.type));
</script>

<template>
  <section v-if="growth" class="financial-growth" aria-label="Financial growth analysis">
    <header class="growth-head">
      <div>
        <h4>{{ growth.symbol }} · Financial growth</h4>
        <p>Business expansion and earnings growth, independent of share-price returns.</p>
      </div>
      <div v-if="!growth.unsupported" class="growth-summary">
        <div><strong>{{ score(growth.score) }}<small v-if="growth.score != null">/10</small></strong><AnalysisStatus :status="ratingStatus(growth.score,10)" :label="band" :provisional="growth.provisional"/></div>
        <div><strong>{{ growth.coverage }}%</strong><span>Weighted data coverage</span></div>
        <div><strong>{{ growth.rank == null ? (growth.peerCounts?.comparable ?? 0) : '#' + growth.rank }}<small v-if="growth.rank != null"> / {{ growth.ranking.length }}</small></strong><span>{{ growth.rank == null ? "Comparable growth peers" : "Comparable peer rank" }}</span></div>
      </div>
    </header>
    <p v-if="growth.unsupported">Financial growth scoring requires a classified operating company. Not applicable to funds or unclassified listings.</p>
    <template v-else>
      <p v-if="growth.provisional" class="growth-note">Includes recent provider observations; not filing-verified. Research only.</p>
      <p v-if="lender" class="growth-note">Financial-sector model: operating and free cash-flow CAGR are excluded because financing flows are part of the business.</p>
      <p v-for="row in growth.rows.filter(r=>r.primary).slice(0,2)" :key="row.id">
        <strong>{{ row.label }} · {{ pct(row.primary.value) }}</strong>
        {{ row.primary.comparisonPeriod || 'Prior year' }} → {{ row.primary.period }} · {{ row.primary.verified ? 'Filed' : 'Provisional' }}
      </p>
      <p v-if="growth.score==null">Partial evidence. Scoring needs at least two metrics and 50% of model weight.</p>
      <details class="growth-evidence"><summary>All periods and metrics</summary>
      <div class="growth-scroll">
        <table class="growth-table">
          <thead><tr><th scope="col">Growth metric</th><th scope="col">Recent YoY</th><th scope="col">1Y FY</th><th scope="col">3Y CAGR</th><th scope="col">5Y CAGR</th><th scope="col">1Y vs 3Y trend</th><th scope="col">Score / 10</th></tr></thead>
          <tbody>
            <tr v-for="row in growth.rows" :key="row.id">
              <th scope="row">{{ row.label }}<small>{{ row.weight }}% weight</small></th>
              <td v-for="key in ['recent', 1, 3, 5]" :key="key" :data-label="key==='recent' ? 'Recent YoY' : key===1 ? '1Y FY' : key+'Y CAGR'">
                <template v-if="row.values[key]">
                  <AnalysisStatus :status="directionStatus(row.values[key].value)" :label="pct(row.values[key].value)" :provisional="!row.values[key].verified"/>
                  <small>{{ row.values[key].period }}</small>
                  <small v-if="row.primary?.key === row.values[key].key" class="growth-used">Scored</small>
                </template>
                <AnalysisStatus v-else status="unknown" label="Unavailable"/>
              </td>
              <td data-label="1Y vs 3Y trend"><template v-if="row.acceleration != null"><AnalysisStatus :status="directionStatus(row.acceleration)" :label="(row.acceleration>0?'+':'')+row.acceleration.toFixed(1)+' pp'"/><small>{{ row.acceleration > 0 ? 'Accelerating' : row.acceleration < 0 ? 'Slowing' : 'Steady' }}</small></template><AnalysisStatus v-else status="unknown" label="Unavailable"/></td>
              <td data-label="Score / 10"><AnalysisStatus :status="ratingStatus(row.score,10)" :label="row.score==null?(row.primary?'Growth observation':'Growth evidence needed'):score(row.score)+'/10'" :provisional="row.primary && !row.primary.verified"/><small v-if="row.primary">{{ row.primary.verified ? 'Filed' : 'Provider' }}</small></td>
            </tr>
          </tbody>
        </table>
      </div>
      <DisclosureEnd/>
      </details>
      <details class="growth-evidence">
        <summary>Sources, formulas and missing data</summary>
        <p>Annual growth = (ending value ÷ starting value)^(1 ÷ years) − 1. Non-positive starting values and negative multi-year ending values cannot produce a meaningful CAGR. Missing values are excluded, not scored as zero. The trend column compares the latest fiscal-year growth rate against the 3-year CAGR in percentage points; it is not counted again in the score.</p>
        <p>Metric score: 0% growth = 4/10, 10% = 6/10, 20% = 8/10, 30% or above = 10/10. Scores are bounded at 0–10. Each metric uses 3Y first, then 5Y, 1Y, or recent YoY. At least two metrics and 50% of the model weight are needed.</p>
        <ul>
          <template v-for="row in growth.rows" :key="row.id">
            <li v-for="item in Object.values(row.values).filter(Boolean)" :key="item.key">
              <strong>{{ row.label }} · {{ pct(item.value) }}</strong> · {{ item.period }}<template v-if="item.comparisonPeriod"> vs {{ item.comparisonPeriod }}</template>
              · {{ item.source }}<template v-if="item.retrievalDate"> · retrieved {{ item.retrievalDate }}</template>
              <template v-if="item.calculation"> · {{ item.calculation }}</template>
              <a v-if="item.sourceUrl" :href="item.sourceUrl" target="_blank" rel="noopener noreferrer">View filing</a>
            </li>
          </template>
        </ul>
      <DisclosureEnd/>
      </details>
      <div class="growth-peers">
        <h5>Growth versus peers</h5>
        <p v-if="!growth.comparisonSample?.length && growth.rank==null">{{ (growth.identifiedPeerCount ?? growth.candidateCount ?? 0)===0 ? 'No direct industry peers returned by available sources.' : 'No shared growth panel meets the scoring requirements.' }} A rank needs three same-industry peers, matching reporting periods and 50% shared weight. {{ growth.identifiedPeerCount ?? growth.candidateCount ?? 0 }} identified · {{ growth.peerCounts?.comparable ?? 0 }} comparable.</p>
        <template v-else>
          <p v-if="growth.rank==null">Direct growth comparison · {{ growth.peerCounts?.comparable }} peer(s) · too few for industry rank. Shared metrics: {{ growth.samplePanel.join(', ') }}.</p>
          <p v-else>Rank among {{ growth.ranking.length }} comparable companies, not the entire market. Shared metrics: {{ growth.panel.join(', ') }}. Your comparable score: {{ score(growth.rankScore) }}/10.</p>
          <div v-for="peer in (growth.rank==null ? growth.comparisonSample : growth.ranking)" :key="peer.symbol" class="growth-peer" :class="{ 'growth-peer-current': peer.current }">
            <span>{{ peer.symbol }}<small v-if="peer.current"> (selected)</small></span>
            <div class="growth-track"><div :style="{ width: (peer.score * 10) + '%' }" /></div>
            <AnalysisStatus :status="ratingStatus(peer.score,10)" :label="score(peer.score)"/>
          </div>
        </template>
      </div>
      <p class="growth-note">Growth figures may include acquisition effects, dilution or one-off earnings. Historical financial growth does not predict future returns.</p>
    </template>
  </section>
</template>

<style scoped>
.financial-growth { border: 1px solid var(--line, #d1d5db); border-radius: 12px; padding: 16px; margin: 12px 0; min-width: 0; }
.growth-head h4, .growth-peers h5 { margin: 0 0 6px; font-size: 1rem; }
.growth-head p, .growth-note, .growth-peers p, .growth-evidence p { font-size: .83rem; opacity: .85; margin: 7px 0; line-height: 1.5; }
.growth-summary { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; margin: 14px 0; }
.growth-summary > div { display: flex; flex-direction: column; gap: 4px; border: 1px solid var(--line, #d1d5db); padding: 12px; border-radius: 8px; }
.growth-summary strong { font-size: 1.6rem; font-variant-numeric: tabular-nums; }
.growth-summary small { font-size: .8rem; }
.growth-summary span { font-size: .75rem; }
.growth-scroll { overflow-x: auto; }
.growth-table { border-collapse: collapse; width: 100%; min-width: 640px; font-size: .83rem; }
.growth-table th, .growth-table td { border-bottom: 1px solid var(--line, #d1d5db); padding: 10px 8px; text-align: right; vertical-align: top; }
.growth-table th:first-child { text-align: left; }
.growth-table th small,.growth-table td small { display: block; font-size: .7rem; font-weight: 400; color: var(--ink-soft, #737b89); margin-top: 3px; }
.growth-table td .growth-used { color: inherit; font-weight: 600; }
.positive { color: #16845a; }.negative { color: #c14848; }
.growth-evidence { margin: 14px 0; font-size: .83rem; }
.growth-evidence summary { cursor: pointer; font-weight: 600; }
.growth-evidence li { margin-bottom: 6px; overflow-wrap: anywhere; }
.growth-peer { display: grid; grid-template-columns: minmax(105px,1fr) 2fr 40px; align-items: center; gap: 12px; padding: 7px 0; font-size: .83rem; }
.growth-peer-current { font-weight: 700; }
.growth-track { height: 8px; border-radius: 5px; background: #94a3b833; overflow: hidden; }
.growth-track div { height: 100%; background: #5585b9; border-radius: 5px; }
.growth-peer-current .growth-track div { background: #16845a; }
@media (max-width: 550px) { .financial-growth { padding: 10px; }.growth-summary > div { padding: 8px; }.growth-summary strong { font-size: 1.2rem; } }
@media(max-width:640px){
.growth-scroll{overflow:visible}.growth-table{min-width:0;display:block}.growth-table thead{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}.growth-table tbody{display:grid;gap:10px}.growth-table tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border:1px solid var(--line);border-radius:10px;overflow:hidden}.growth-table th[scope=row]{grid-column:1/-1;background:var(--canvas-lift);padding:10px}.growth-table td{min-width:0;text-align:left;padding:9px;overflow-wrap:anywhere}.growth-table td::before{content:attr(data-label);display:block;color:var(--ink-soft);font-size:12px;font-weight:600;margin-bottom:4px}.growth-summary{gap:5px}.growth-summary>div{min-width:0;padding:7px;overflow-wrap:anywhere}.growth-peer{grid-template-columns:minmax(70px,1fr) minmax(0,1fr) auto;gap:6px}
}
</style>
