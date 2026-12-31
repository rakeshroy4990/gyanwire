<script setup>
import DisclosureEnd from './DisclosureEnd.vue';
import IndustryPeerUniverse from './IndustryPeerUniverse.vue';
import {computed} from 'vue';
import AnalysisStatus from './AnalysisStatus.vue';
import {ratingStatus} from '../../utils/deepAnalysisStatus.js';
import {peerRankSummary} from '../../utils/deepAnalysisDetailStatus.js';
const props=defineProps({
  check: { type: Object, required: true },
  valuesHidden: { type: Boolean, default: false },
});
const rank=computed(()=>peerRankSummary(props.check));
</script>

<template>
  <IndustryPeerUniverse v-if="check.peerUniverse?.rows?.length" :universe="check.peerUniverse"/>
  <p v-if="check.comparisonRows?.length===1 && check.comparisonRows[0].current">{{ check.comparisonRows[0].symbol }} · No common peer scoring panel yet. Company observations are not a relative rank.</p>
  <div v-else-if="check.comparisonRows?.length && (!check.peerUniverse || check.comparisonRows.some(row=>!row.current && row.peerScore!=null))"  class="standing-comparison" aria-label="Same-sector peer comparison">
    <h4 v-if="check.peerUniverse?.rows?.length>1" class="standing-sector">Scored comparison sample</h4>
    <p v-if="check.comparisonSector" class="standing-sector">{{ check.comparisonSector }}<template v-if="check.peerClassification"> · {{ check.peerClassification.industry }} · <a :href="check.peerClassification.sourceUrl" target="_blank" rel="noopener noreferrer">Source</a></template></p>
    <div v-if="rank" class="standing-note"><AnalysisStatus :status="rank.status" :label="(rank.tied?'Tied ':'')+'#'+rank.rank+' of '+rank.total+' · Top '+Math.ceil(rank.top)+'%'"/> · Comparable displayed sample<p v-if="rank.metrics.length">{{ rank.metrics.map(m=>m.label+' #'+m.rank+'/'+m.total).join(' · ') }}</p></div>
    <div v-if="check.switchDecision" class="standing-decision">
      <div class="standing-decision__header">
        <strong>{{ check.switchDecision.action }}</strong>
        <span class="standing-rotation">{{ check.switchDecision.switchPct ? 'Review up to ' + check.switchDecision.switchPct + '%' : '0% peer-driven rotation' }}</span>
      </div>
      <p v-if="check.switchDecision.bestSymbol" class="standing-note">
        Strongest compared peer(s): <strong>{{ check.switchDecision.bestSymbols?.join(" / ") || check.switchDecision.bestSymbol }}</strong>
        <template v-if="check.switchDecision.gap != null"> · {{ check.switchDecision.gap >= 0 ? '+' : '' }}{{ check.switchDecision.gap }} points versus current stock</template>
      </p>
      <p>{{ check.switchDecision.reason }}</p>
      <template v-if="check.switchDecision.candidateSymbol">
        <p class="standing-note">Illustrative destination: <strong>{{ check.switchDecision.candidateSymbol }}</strong>. Check its own price, risk, expected return and existing portfolio weight before any trade.</p>
        <div v-if="check.switchScenario" class="standing-economics">
          <div><small>Shares to review for sale</small><strong>{{ valuesHidden ? '•••' : check.switchScenario.shares.toLocaleString('en-IN') }}</strong></div>
          <div><small>Gross switch amount</small><strong>{{ valuesHidden ? '₹••••' : '₹' + Math.round(check.switchScenario.gross).toLocaleString('en-IN') }}</strong></div>
          <div><small>Assumed charges ({{ check.switchDecision.policy.estimatedChargesPct }}%)</small><strong>{{ valuesHidden ? '₹••••' : '₹' + Math.round(check.switchScenario.charges).toLocaleString('en-IN') }}</strong></div>
          <div><small>Estimated tax reserve</small><strong>{{ check.switchScenario.tax == null ? 'Unknown' : valuesHidden ? '₹••••' : '₹' + Math.round(check.switchScenario.tax).toLocaleString('en-IN') }}</strong></div>
          <div><small>Net available for peer</small><strong>{{ check.switchScenario.net == null ? 'Unknown' : valuesHidden ? '₹••••' : '₹' + Math.round(check.switchScenario.net).toLocaleString('en-IN') }}</strong></div>
          <div><small>Cost-recovery hurdle¹</small><strong>{{ check.switchScenario.hurdlePct == null ? 'Unknown' : valuesHidden ? '•••%' : check.switchScenario.hurdlePct.toFixed(2) + '%' }}</strong></div>
        </div>
        <p v-if="check.switchScenario" class="standing-note">¹ Additional relative return needed just to recover the modeled switching costs; not a forecast. Tax uses available FIFO lots, {{ check.switchScenario.assumedNoExemption ? 'assumes no remaining annual exemption, ' : '' }}excludes surcharge, and is not a final tax calculation. Charges are an assumption, not a broker quote.</p>
        <p v-else class="standing-note">Exact share count and amount are unavailable until a valid current holding, sellable quantity and usable price are available.</p>
      </template>
      <p class="standing-note">Peer-only review · not an order or replacement for the stock action plan. A quality score is not an expected return.</p>
    </div>
    <div class="standing-table-wrap">
      <table class="standing-table">
        <thead>
          <tr>
            <th scope="col">Company</th>
            <th scope="col">{{ check.provisional ? 'Research score' : 'Quality score' }}</th>
            <th scope="col">Gap vs current</th>
            <th scope="col">Valuation snapshot</th>
            <th scope="col">Relative business strengths / weaknesses</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in check.comparisonRows" :key="row.symbol" :class="{ 'standing-current': row.current }">
            <th scope="row">
              {{ row.symbol }}
              <small v-if="row.current">Current stock</small>
              <small v-else-if="row.relatedPeer">Related business · context only</small>
              <small v-else-if="row.peerClassification">Direct peer</small>
              <small v-else-if="row.referenceOnly">Reference peer</small>
            </th>
            <td :data-label="check.provisional ? 'Research score' : 'Quality score'"><AnalysisStatus :status="check.provisional?'info':ratingStatus(row.current ? row.currentScore : row.peerScore)" :label="(row.current ? row.currentScore : row.peerScore)==null?'Not available':(row.current ? row.currentScore : row.peerScore)+'/100'" :provisional="check.provisional"/></td>
            <td data-label="Gap vs current">
              <span v-if="row.current">Baseline</span>
              <strong v-else-if="row.gap != null" :class="row.gap > 0 ? 'standing-positive' : row.gap < 0 ? 'standing-negative' : ''">{{ row.gap > 0 ? '+' : '' }}{{ row.gap }} pts</strong>
              <span v-else>Not available</span>
              <small v-if="!row.current && row.currentScore != null">vs {{ row.currentScore }}/100</small>
            </td>
            <td data-label="Valuation">
              <template v-if="row.valuation">
                <strong>{{ row.valuation.label }} {{ row.valuation.value.toFixed(2) }}x</strong>
                <small v-if="row.valuationGapPct != null">{{ row.valuationGapPct > 0 ? '+' : '' }}{{ row.valuationGapPct.toFixed(1) }}% multiple vs current</small>
                <small>{{ row.valuation.observation }} · {{ row.valuation.source }}</small>
              </template>
              <span v-else>Not available</span>
            </td>
            <td data-label="Business comparison">
              <span v-if="row.current">Comparison baseline</span>
              <template v-else-if="row.gap != null">
                <span v-if="row.strongerMetrics?.length" class="standing-positive">Better: {{ row.strongerMetrics.join(', ') }}</span>
                <span v-if="row.weakerMetrics?.length" class="standing-negative standing-line">Weaker: {{ row.weakerMetrics.join(', ') }}</span>
                <span v-if="!row.strongerMetrics?.length && !row.weakerMetrics?.length">Similar on scored metrics</span>
              </template>
              <span v-else>Not enough comparable data</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <details class="standing-details">
      <summary>Reported metrics and sources</summary>
      <div v-for="row in check.comparisonRows" :key="row.symbol" class="standing-evidence">
        <strong>{{ row.symbol }}</strong>
        <div v-if="row.metrics?.length" class="standing-metrics">
          <span v-for="metric in row.metrics" :key="metric.label" :title="metric.calculation || undefined">
            {{ metric.label }}: <strong>{{ metric.value }}</strong>
            <a v-if="metric.sourceUrl" :href="metric.sourceUrl" target="_blank" rel="noopener noreferrer" :aria-label="'Source for ' + row.symbol + ' ' + metric.label">source</a>
            <a v-if="metric.comparisonSourceUrl" :href="metric.comparisonSourceUrl" target="_blank" rel="noopener noreferrer" :aria-label="'Comparison filing for ' + row.symbol + ' ' + metric.label">comparison filing</a>
          </span>
          <small v-if="row.metrics[0].period">Period ended {{ row.metrics[0].period }}</small>
        </div>
        <div v-else-if="row.snapshot?.length" class="standing-metrics">
          <small>Provider snapshot · not used in quality score</small>
          <span v-for="metric in row.snapshot" :key="metric.label" :title="metric.source + ' · Data date ' + metric.observation">{{ metric.label }}: <strong>{{ metric.value }}</strong></span>
          <small>Data date {{ row.snapshot[0].observation }} · {{ row.snapshot[0].source }}</small>
        </div>
        <span v-else>Not available</span>
      </div>
    <DisclosureEnd/>
      </details>
    <p v-if="check.comparisonRows.length === 1" class="standing-note" role="status">No verified comparable companies available yet. The selected stock remains visible.</p>
    <p v-else-if="check.comparisonRows.length < 4" class="standing-note">Only {{ check.comparisonRows.length - 1 }} comparator(s) in this scoring sample.</p>
    <p v-if="check.provisional" class="standing-note">{{ check.statusLabel }}</p>
    <p v-else-if="check.peerClassification" class="standing-note">Related businesses are context only, excluded from industry valuation and rank.</p>
    <p v-else class="standing-note">Rank requires a common metric panel; valuation snapshots are separate from business quality.</p>
  </div>
</template>

<style scoped>
.standing-comparison { display: grid; gap: .65rem; margin-top: .6rem; }
.standing-sector { font-weight: 600; margin: 0; }
.standing-note { font-size: .78rem; margin: 0; color: var(--ink-soft, inherit); }
.standing-decision { display: grid; gap: .55rem; padding: .85rem; border: 1px solid var(--line, #8884); border-radius: .65rem; background: var(--canvas, #8881); }
.standing-decision p { margin: 0; font-size: .84rem; line-height: 1.5; }
.standing-decision__header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .4rem; }
.standing-rotation { font-weight: 600; font-size: .78rem; border: 1px solid var(--line, #8884); padding: .25rem .5rem; border-radius: .35rem; }
.standing-economics { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: .6rem; }
.standing-economics div { display: grid; gap: .3rem; padding: .5rem; border-top: 1px solid var(--line, #8884); }
.standing-economics small { font-size: .75rem; color: var(--ink-soft, inherit); }
.standing-table-wrap { overflow-x: auto; }
.standing-table { width: 100%; border-collapse: collapse; font-size: .78rem; text-align: left; }
.standing-table th, .standing-table td { padding: .6rem .45rem; border-bottom: 1px solid var(--line, #8883); }
.standing-table th { font-weight: 600; }
.standing-table td { font-variant-numeric: tabular-nums; vertical-align: top; }
.standing-positive { color: var(--good, #16834e); }
.standing-negative { color: var(--danger, #c04a48); }
.standing-line { display: block; margin-top: .25rem; }
.standing-metrics { display: flex; flex-wrap: wrap; gap: .35rem .8rem; }
.standing-metrics small { flex-basis: 100%; }
.standing-metrics a { font-size: .7rem; }
.standing-table small { display: block; font-weight: 400; opacity: .8; }
.standing-current { background: var(--canvas, #8881); }
.standing-details { font-size: .78rem; border: 1px solid var(--line, #8883); border-radius: .4rem; padding: .55rem; }
.standing-details summary { cursor: pointer; font-weight: 600; }
.standing-evidence { display: grid; gap: .3rem; padding: .65rem 0; border-bottom: 1px solid var(--line, #8883); }
@media(max-width:640px){
  .standing-comparison{min-width:0;gap:10px}.standing-table-wrap{overflow:visible;min-width:0}.standing-table{display:block;width:100%;font-size:13px}.standing-table thead{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}.standing-table tbody{display:grid;gap:8px}.standing-table tr{display:grid;padding:10px;border:1px solid var(--line,#8884);border-radius:10px;min-width:0}.standing-table th[scope=row]{font-size:14px;padding:4px 0 8px;border-bottom:1px solid var(--line,#8884)}.standing-table td{display:grid;grid-template-columns:minmax(0,40%) minmax(0,1fr);gap:4px 8px;padding:6px 0;border:0;text-align:left;overflow-wrap:anywhere}.standing-table td::before{content:attr(data-label);color:var(--ink-soft);font-size:12px;font-weight:600;grid-row:1 / span 3}.standing-table td>*{grid-column:2}.standing-table td{align-items:start}.standing-current{border-color:var(--accent)!important}.standing-decision{padding:10px}.standing-note{font-size:13px}
}
</style>
