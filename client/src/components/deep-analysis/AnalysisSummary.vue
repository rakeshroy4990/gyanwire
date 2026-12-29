<script setup>
import { computed, ref } from 'vue';
import { maskPositionText } from '../../utils/rupeePrivacy.js';
import StandingPeerComparison from './StandingPeerComparison.vue';
import StockForecastCard from './StockForecastCard.vue';
import AnalystTargetsCard from './AnalystTargetsCard.vue';
import StockDividendCard from './StockDividendCard.vue';
import ResearchEvidencePanel from './ResearchEvidencePanel.vue';

const props = defineProps({
  summary:Object, stock:Object, plan:Object, hidden:Boolean, quote:Object, forecast:Object,
  targets:Object, dividend:Object, growth:Object, riskStyle:String, years:Number,
});
const emit = defineEmits(['growth','retry','refresh','retrySource']);
const expandedId = ref(null);
const main = computed(()=>props.summary.rows.filter(r=>r.portfolioImpact || !['missing','unsupported'].includes(r.state)));
const gaps = computed(()=>props.summary.rows.filter(r=>!main.value.includes(r)));
const triggers = new Map();
function toggle(id) {
  expandedId.value = expandedId.value === id ? null : id;
}
function close() {
  triggers.get(expandedId.value)?.focus();
  expandedId.value=null;
}
</script>

<template>
  <div class="analysis" @keydown.esc="close">
    <section class="decision" aria-label="Stock verdict and next step summary">
      <div class="identity">
        <strong :title="stock.companyName">{{ stock.symbol }} · {{ stock.exchange || stock.sector }}</strong>
        <span v-if="quote">₹{{ quote.price.toLocaleString('en-IN') }} · {{ new Date(quote.tradedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}) }} IST</span>
        <span v-else-if="stock.marketSession">Current quote unavailable</span>
      </div>
      <div class="decision-line">
        <h3>{{ summary.hero.title }}</h3>
        <strong>{{ summary.hero.label }}</strong>
      </div>
      <div class="identity">
        <span>{{ summary.hero.reason }}</span>
        <button type="button" :ref="el=>triggers.set('plan',el)" :aria-expanded="expandedId==='plan'" aria-controls="analysis-plan" @click="toggle('plan')">{{ expandedId==='plan' ? 'Close' : summary.hero.blocked ? 'Review evidence' : 'Review plan' }}</button>
      </div>
      <p v-if="summary.impact" class="position-overview">{{ summary.impact.headline }}</p>
      <slot v-else name="holding"/>
      <p v-if="plan?.isSampleData"  role="alert">Practice prices only. Do not trade.</p>
      <template v-if="!summary.hero.blocked">
        <p v-for="item in plan.checklist?.filter(i=>i.triggered)" :key="item.text" role="status">{{ maskPositionText(item.text,hidden) }}</p>
      </template>
    </section>
    <div id="analysis-plan" v-show="expandedId==='plan'" class="evidence">
      <p>{{ stock.companyName || stock.symbol }} · Company model · {{ summary.hero.model.replaceAll('_',' ') }}</p>
      <p v-if="stock.research?.issuerResolved===false">No verified issuer match. Check the ISIN and exchange before comparing financials.</p>
      <p v-if="stock.research?.history?.reasonCode==='ARCHIVE_GAP'">{{ stock.coverage?.missingArchives }} sessions missing from the archive.</p>
      <p v-if="summary.hero.blocked && plan?.action?.subtitle && !plan.isSampleData">{{ maskPositionText(plan.action.subtitle,hidden) }}</p>
      <p v-if="plan?.overallRating?.basisNote">{{ plan.overallRating.basisNote }}</p>
      <details v-if="plan?.ratingSections?.some(s=>s.id==='growth')"><summary>Growth contribution including share returns</summary>
        <p v-for="check in plan.ratingSections.find(s=>s.id==='growth').checks" :key="check.id">{{ check.title }} · {{ check.headlineValue }} · {{ check.statusLabel }}</p>
      </details>
      <p v-if="plan?.overallRating?.missingCheckTitles?.length">Missing checks · {{ plan.overallRating.missingCheckTitles.join(', ') }}</p>
      <slot v-if="expandedId==='plan' && !plan?.isSampleData" name="plan"/>
      <button v-if="!plan" type="button" @click="emit('growth')">Review financial results</button>
    </div>
    <template v-for="row in main" :key="row.id">
      <button class="analysis-row" type="button" :ref="el=>triggers.set(row.id,el)"
        :aria-expanded="expandedId===row.id" :aria-controls="'analysis-'+row.id"
        @click="row.state==='failed' ? emit('retrySource',row.id) : toggle(row.id)">
        <strong>{{ row.title }}</strong>
        <span class="signal" :class="row.tone">{{ row.provisional ? 'Provisional · ' : '' }}{{ row.label }}</span>
        <span class="reason">{{ row.reason }}<small v-if="row.portfolioImpact" class="position-impact">{{ row.portfolioImpact.headline }}</small></span>
        <span class="link">{{ expandedId===row.id ? 'Close' : row.actionLabel }}</span>
      </button>
      <div v-show="expandedId===row.id" :id="'analysis-'+row.id" class="evidence">
        <template v-if="expandedId===row.id">
          <p v-if="row.portfolioImpact" class="position-detail">{{ row.portfolioImpact.detail }}</p>
          <template v-if="row.id==='growth'">
            <p v-for="metric in (growth?.rows || []).filter(m=>m.primary).slice(0,2)" :key="metric.id">{{ metric.label }} · {{ metric.primary.value.toFixed(1) }}% · {{ metric.primary.period }} · {{ metric.primary.source }}</p>
            <p v-if="growth?.score==null">A score needs two metrics covering at least 50% of the model.</p>
            <button type="button" @click="emit('growth')">All growth periods and sources</button>
          </template>
          <template v-else-if="row.id==='outlook'">
            <StockForecastCard :view="forecast"/>
            <AnalystTargetsCard v-if="targets" :view="targets"/>
          </template>
          <template v-else-if="row.id==='dividend'">
            <p v-if="row.dividendObservation">{{ row.dividendObservation.value.toFixed(2) }}% provider-reported yield · {{ row.dividendObservation.source }} · {{ row.dividendObservation.asOf }}. Issuer-level observation; annual payout and payment history are not verified for this listing.</p>
            <StockDividendCard v-if="dividend && !row.portfolioImpact" :quote="dividend" :plan="plan || {isSampleData:true}" :values-hidden="hidden"/>
          </template>
          <StandingPeerComparison v-else-if="row.id==='standing' && row.comparison" :check="row.comparison" :values-hidden="hidden"/>
          <ResearchEvidencePanel v-else-if="row.id==='finance' || row.id==='value'" :row="row"/>
          <template v-else>
            <slot v-if="row.id==='price'" name="history"/>
            <p v-if="row.method">{{ row.method }}</p>
            <p v-if="row.state==='loading'">Waiting for evidence…</p>
            <p v-if="row.id==='price' && !stock.found">No trades found. Choose another price history period.</p>
            <article v-for="check in row.checks?.filter(c=>c.hasData!==false && (c.status!=='missing' || (c.hasData && c.evidenceBasis==='provider_observation')))" :key="check.id">
              <strong>{{ check.title }} · {{ check.headlineValue }}</strong>
              <span> {{ check.statusLabel }} {{ check.score!=null ? check.score+'/100' : '' }}</span>
              <p>{{ check.plainMeaning }}</p>
              <p v-if="check.exampleSentence">{{ check.exampleSentence }}</p>
              <a v-if="check.sourceUrl" :href="check.sourceUrl">View filing</a>
              <a v-if="check.comparisonSourceUrl" :href="check.comparisonSourceUrl">Comparison filing</a>
            </article>
          </template>
        </template>
      </div>
    </template>
    <template v-if="gaps.length">
      <button type="button" :ref="el=>triggers.set('gaps',el)" :aria-expanded="expandedId==='gaps'" aria-controls="analysis-gaps" @click="toggle('gaps')">Data gaps ({{ gaps.length }}) · {{ gaps.map(r=>r.title).join(', ') }}</button>
      <div id="analysis-gaps" v-show="expandedId==='gaps'" class="evidence">
        <div v-for="row in gaps" :key="row.id">
          <p><strong>{{ row.title }}</strong> · {{ row.reason }}</p>
          <p v-if="row.portfolioImpact" class="position-detail">{{ row.portfolioImpact.headline }} · {{ row.portfolioImpact.detail }}</p>
          <button v-if="row.id==='growth'" @click="emit('growth')">Inspect periods</button>
          <template v-else-if="row.id==='outlook'">
            <StockForecastCard v-if="forecast" :view="forecast"/>
            <AnalystTargetsCard v-if="targets" :view="targets"/>
          </template>
          <p v-else-if="row.id==='standing'">Review industry and reporting periods in company filings.</p>
          <template v-else-if="row.checks?.length">
            <p>Check {{ row.checks.map(c=>c.title).join(', ') }}</p>
            <p v-for="check in row.checks.filter(c=>c.hasData && c.headlineValue)" :key="check.id">{{ check.headlineValue }} · {{ check.statusLabel }} · {{ check.period }}</p>
          </template>
          <p v-else>Check the latest company disclosures.</p>
        </div>
      </div>
    </template>
    <div class="settings">
      <button type="button" :ref="el=>triggers.set('settings',el)" aria-controls="analysis-settings" :aria-expanded="expandedId==='settings'" @click="toggle('settings')">Price history period · {{ years }}Y requested<span v-if="plan?.historyLabel"> · {{ plan.historyLabel }} used</span> · {{ riskStyle }}</button>
      <button type="button" @click="emit('refresh')">Refresh stock</button>
    </div>
    <div id="analysis-settings" v-show="expandedId==='settings'" class="evidence"><slot name="settings"/></div>
  </div>
</template>

<style scoped>
.analysis{min-width:0;overflow-wrap:anywhere;--line:color-mix(in srgb,currentColor 15%,transparent);--accent:var(--accent-text,#2885ca)}
.decision{border:1px solid var(--line);border-inline-start:4px solid var(--accent);padding:14px 18px;border-radius:14px;background:color-mix(in srgb,var(--accent) 5%,transparent)}
.identity,.decision-line,.settings{display:flex;gap:6px 14px;align-items:center;justify-content:space-between;flex-wrap:wrap;font-size:14px}
.decision-line{margin:8px 0;font-size:16px}
h3,p{margin:4px 0}
button{font:inherit;color:inherit;background:transparent;border:none;cursor:pointer;padding:9px 0;text-decoration:underline;text-underline-offset:3px;text-align:left}
button:focus-visible{outline:2px solid currentColor;outline-offset:2px}
button.analysis-row{width:100%;display:grid;grid-template-columns:1.1fr 1.3fr 2.6fr 1fr;align-items:center;gap:6px 14px;border-bottom:1px solid var(--line);font-size:14px;padding:14px 10px;text-decoration:none}
.analysis-row:hover,.analysis-row[aria-expanded=true],.evidence{background:color-mix(in srgb,currentColor 5%,transparent)}
.signal{font-weight:600}
.position-impact{display:block;margin-top:4px;color:var(--ink-soft,currentColor);font-size:.87em;font-weight:600}
.position-overview,.position-detail{font-size:13px;color:var(--ink-soft,currentColor)}
.position-detail{padding:6px 0 10px;border-bottom:1px solid var(--line)}
.good{color:light-dark(#076343,#66dbaa)}
.caution{color:light-dark(#922a16,#ffa597)}
.link{text-align:right;text-decoration:underline;text-underline-offset:3px}
.evidence{padding:12px;overflow:auto;font-size:14px;border-radius:10px}
article{padding:9px 0;border-bottom:1px solid var(--line)}
@media(max-width:800px){
  button.analysis-row{grid-template-columns:minmax(0,1fr) minmax(0,auto);padding:12px 4px;gap:5px 8px;font-size:13px}
  .signal{text-align:right}
  .reason{grid-column:1;min-width:0}
  .link{grid-column:2;text-align:right;white-space:nowrap}
  .decision{padding:10px}
}
@media(max-width:400px){
  button.analysis-row{grid-template-columns:minmax(0,1fr) minmax(0,45%);font-size:12px;gap:6px}
  .link{white-space:normal}
}
</style>
