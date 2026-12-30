<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import {checkBadgeStatus,checkStatus,drawdownStatus,volatilityStatus,recentDrawdown} from '../../utils/deepAnalysisDetailStatus.js';
import { buildAnalysisAttention } from '../../utils/deepAnalysisAttention.js';
import AnalysisStatus from './AnalysisStatus.vue';
import PositionRiskCard from './PositionRiskCard.vue';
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
const showAll = ref(false);
const attention = computed(()=>buildAnalysisAttention(props.summary.rows,{warnings:props.summary.warnings,positionRisk:props.summary.positionRisk}));
const priceRow=computed(()=>props.summary.rows.find(r=>r.id==='price'));
const historyScoped=computed(()=>priceRow.value?.state==='ready'&&props.stock.coverage?.basis==='TOTAL_RETURN'&&props.stock.coverage.missingArchives===0&&!props.plan?.isSampleData);
const currentDrawdown=computed(()=>historyScoped.value?recentDrawdown(props.stock):null);
const fmtPercent=n=>Number.isFinite(n)?n.toFixed(1)+'%':'Unavailable';
const observations = computed(()=>showAll.value ? attention.value.observations : attention.value.observations.slice(0,3));
const riskFor = id => props.summary.warnings?.find(w=>w.target===id);
watch(()=>JSON.stringify([props.stock.symbol,props.stock.exchange,props.stock.listingId]),()=>{showAll.value=false;expandedId.value=null;priorityTrigger=null;});
const main = computed(()=>props.summary.rows.filter(r=>r.portfolioImpact || !['missing','unsupported'].includes(r.state)));
const gaps = computed(()=>props.summary.rows.filter(r=>!main.value.includes(r)));
const triggers = new Map();
let priorityTrigger = null;
async function inspect(item,event) {
  if(item.target==='portfolio-risk'){
    priorityTrigger=event.currentTarget;
    expandedId.value='portfolio-risk';
    await nextTick();
    triggers.get('evidence-portfolio-risk')?.focus();
    return;
  }
  const row=props.summary.rows.find(r=>r.id===item.target);
  if (!row) return;
  priorityTrigger=event.currentTarget;
  expandedId.value=main.value.includes(row)?row.id:'gaps';
  await nextTick();
  const el=triggers.get('evidence-'+row.id);
  el?.focus();
}

function toggle(id) {
  priorityTrigger=null;
  expandedId.value = expandedId.value === id ? null : id;
}
function close() {
  (priorityTrigger || triggers.get(expandedId.value))?.focus();
  priorityTrigger=null;
  expandedId.value=null;
}
</script>

<template>
  <div class="analysis" @keydown.esc="close">
    <section class="decision" :data-da-status="summary.hero.status" aria-label="Stock verdict and next step summary">
      <div class="identity">
        <strong :title="stock.companyName">{{ stock.symbol }} · {{ stock.exchange || stock.sector }}</strong>
        <span v-if="quote">₹{{ quote.price.toLocaleString('en-IN') }} · {{ new Date(quote.tradedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}) }} IST</span>
        <span v-else-if="stock.marketSession">Current quote unavailable</span>
      </div>
      <div class="decision-line">
        <h3>{{ summary.hero.title }}</h3>
        <AnalysisStatus :status="summary.hero.status" :label="summary.hero.label" :provisional="summary.hero.provisional"/>
      </div>
      <div class="identity">
        <span>{{ summary.hero.reason }}</span>
        <button type="button" :ref="el=>triggers.set('plan',el)" :aria-expanded="expandedId==='plan'" aria-controls="analysis-plan" @click="toggle('plan')">{{ expandedId==='plan' ? 'Close' : summary.hero.blocked ? 'Review evidence' : 'Review plan' }}</button>
      </div>
      <p class="coverage" v-if="summary.hero.coverage">{{ summary.hero.coverage.used }} of {{ summary.hero.coverage.total }} applicable checks scored<span v-if="summary.hero.provisional"> · Provisional rating</span></p>
      <p v-if="summary.impact" class="position-overview">{{ summary.impact.headline }}</p>
      <slot v-else name="holding"/>
      <p v-if="plan?.isSampleData"  role="alert">Practice prices only. Do not trade.</p>
      <template v-if="!summary.hero.blocked">
        <p v-for="item in plan.checklist?.filter(i=>i.triggered && (!hidden || !['configured-cap','rating-cap','rating-risk'].includes(i.kind)))" :key="item.text" role="status">{{ maskPositionText(item.text,hidden) }}</p>
      </template>
    </section>
    <section class="attention" aria-label="Analysis priorities">
      <div class="attention-counts" aria-label="Section status counts">
        <div v-for="item in [{key:'positive',title:'Strengths',status:'positive'},{key:'concern',title:'Concerns',status:'weak'},{key:'critical',title:'Critical risks',status:'critical'},{key:'gaps',title:'Data gaps',status:'unknown'}]" :key="item.key" class="attention-count" :data-da-status="item.status">
          <strong>{{ attention.counts[item.key] }}</strong><span>{{ item.title }}</span>
        </div>
      </div>
      <p v-if="attention.counts.provisional || attention.counts.informational" class="coverage">
        {{ attention.counts.provisional ? attention.counts.provisional+' provisional section(s). ' : '' }}{{ attention.counts.informational ? attention.counts.informational+' information or forecast section(s) excluded from risk counts.' : '' }}
      </p>
      <div v-if="observations.length" class="attention-list" :class="{'all-observations':showAll}">
        <button v-for="item in observations" :key="item.id" type="button" class="priority" :data-da-status="item.status" @click="inspect(item,$event)">
          <span class="priority-name"><AnalysisStatus :status="item.status" :provisional="item.provisional"/><strong>{{ item.title }}</strong></span>
          <span class="priority-reason">{{ item.reason }}</span>
          <span class="priority-link">Review evidence →</span>
        </button>
      </div>
      <button v-if="attention.observations.length>1" type="button" class="more-observations" :class="{'mobile-only':attention.observations.length<=3}" :aria-expanded="showAll" @click="showAll=!showAll">{{ showAll ? 'Show fewer observations' : 'Show all '+attention.observations.length+' observations' }}</button>
    </section>
    <div v-if="summary.positionRisk" id="analysis-portfolio-risk" :ref="el=>triggers.set('evidence-portfolio-risk',el)" tabindex="-1" class="position-risk-focus"><PositionRiskCard :risk="summary.positionRisk"/></div>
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
      <button class="analysis-row" :data-da-status="riskFor(row.id)?.status || row.status" type="button" :ref="el=>triggers.set(row.id,el)"
        :aria-expanded="expandedId===row.id" :aria-controls="'analysis-'+row.id"
        @click="row.state==='failed' ? emit('retrySource',row.id) : toggle(row.id)">
        <strong>{{ row.title }}</strong>
        <span class="signal"><AnalysisStatus :status="row.status" :label="row.label" :provisional="row.provisional"/><AnalysisStatus v-if="riskFor(row.id)" status="critical" label="Historical risk"/></span>
        <span class="reason">{{ row.reason }}<small v-if="row.portfolioImpact" class="position-impact">{{ row.portfolioImpact.headline }}</small></span>
        <span class="link">{{ expandedId===row.id ? 'Close' : row.actionLabel }}</span>
      </button>
      <div v-show="expandedId===row.id" :id="'analysis-'+row.id" :ref="el=>triggers.set('evidence-'+row.id,el)" tabindex="-1" class="evidence">
        <template v-if="expandedId===row.id">
          <p v-if="riskFor(row.id)" class="risk-detail" data-da-status="critical"><strong>{{ riskFor(row.id).title }}</strong> · {{ riskFor(row.id).reason }}</p>
          <p v-if="row.state==='failed'">Request failed. <button type="button" @click="emit('retrySource',row.id)">Retry source</button></p>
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
            <StockDividendCard v-if="dividend" :quote="dividend" :plan="plan || {isSampleData:true}" :values-hidden="hidden"/>
          </template>
          <StandingPeerComparison v-else-if="row.id==='standing' && row.comparison" :check="row.comparison" :values-hidden="hidden"/>
          <ResearchEvidencePanel v-else-if="row.id==='finance' || row.id==='value'" :row="row"/>
          <template v-else>
            <div v-if="row.id==='price'" class="risk-metric-grid" aria-label="Historical price risk metrics">
              <div><small>Annualised volatility</small><AnalysisStatus :status="historyScoped?volatilityStatus(stock.annualizedVolPct):'unknown'" :label="historyScoped?fmtPercent(stock.annualizedVolPct):'Unavailable'"/></div>
              <div><small>Maximum historical drawdown</small><AnalysisStatus :status="historyScoped?(riskFor('price')?'critical':drawdownStatus(stock.maxDrawdownPct)==='critical'?'weak':drawdownStatus(stock.maxDrawdownPct)):'unknown'" :label="historyScoped?fmtPercent(stock.maxDrawdownPct):'Unavailable'"/></div>
              <div><small>Current drawdown · available recent sample</small><AnalysisStatus :status="currentDrawdown?(drawdownStatus(currentDrawdown.value)==='critical'&&!riskFor('price')?'weak':drawdownStatus(currentDrawdown.value)):'unknown'" :label="currentDrawdown?fmtPercent(currentDrawdown.value):'Unavailable'"/><small v-if="currentDrawdown">{{ currentDrawdown.start }} to {{ currentDrawdown.end }} · {{ currentDrawdown.sessions }} sessions</small></div>
            </div>
            <slot v-if="row.id==='price'" name="history"/>
            <p v-if="row.method">{{ row.method }}</p>
            <p v-if="row.state==='loading'">Waiting for evidence…</p>
            <p v-if="row.id==='price' && !stock.found">No trades found. Choose another price history period.</p>
            <article v-for="check in row.checks?.filter(c=>c.hasData!==false && (c.status!=='missing' || (c.hasData && c.evidenceBasis==='provider_observation')))" :key="check.id">
              <strong>{{ check.title }} · {{ check.headlineValue }}</strong>
              <AnalysisStatus :status="checkBadgeStatus(check)" :label="[check.statusLabel,check.score!=null?check.score+'/100'+(check.id==='peerRank'?' quality':''):'Unscored'].filter(Boolean).join(' · ')" :provisional="check.provisional"/>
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
        <div v-for="row in gaps" :key="row.id" :ref="el=>triggers.set('evidence-'+row.id,el)" tabindex="-1" class="gap-evidence">
          <p><strong>{{ row.title }}</strong> · <AnalysisStatus :status="row.status" :label="row.label"/> · {{ row.reason }}</p>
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
.decision{border:1px solid var(--line);border-inline-start:4px solid var(--da-signal,var(--accent));padding:14px 18px;border-radius:14px;background:color-mix(in srgb,var(--da-signal,var(--accent)) 5%,transparent)}
.identity,.decision-line,.settings{display:flex;gap:6px 14px;align-items:center;justify-content:space-between;flex-wrap:wrap;font-size:14px}
.decision-line{margin:8px 0;font-size:16px}
h3,p{margin:4px 0}
button{font:inherit;color:inherit;background:transparent;border:none;cursor:pointer;padding:9px 0;text-decoration:underline;text-underline-offset:3px;text-align:left}
button:focus-visible{outline:2px solid currentColor;outline-offset:2px}
button.analysis-row{border-inline-start:3px solid var(--da-signal,var(--da-unknown));width:100%;display:grid;grid-template-columns:1.1fr 1.3fr 2.6fr 1fr;align-items:center;gap:6px 14px;border-bottom:1px solid var(--line);font-size:14px;padding:14px 10px;text-decoration:none}
.analysis-row:hover,.analysis-row[aria-expanded=true],.evidence{background:color-mix(in srgb,currentColor 5%,transparent)}
.signal{font-weight:600;display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:0}
.attention{margin:12px 0 8px}
.attention-counts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.attention-count{border:1px solid var(--line);border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:2px;min-width:0}
.attention-count strong{font-size:20px;color:var(--da-signal)}
.attention-count span,.coverage{font-size:12px;color:var(--ink-soft,currentColor)}
.attention-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:8px}
button.priority{display:grid;grid-template-columns:minmax(0,1fr);gap:4px 10px;border:1px solid var(--line);border-inline-start:3px solid var(--da-signal);border-radius:8px;padding:8px 10px;text-decoration:none;background:color-mix(in srgb,var(--da-signal) 4%,transparent)}
.priority-name{display:flex;align-items:center;flex-wrap:wrap;gap:5px;font-size:13px}
.priority-reason{grid-column:1;font-size:12px;line-height:1.4}
.priority-link{grid-column:1;align-self:end;font-size:12px;text-decoration:underline;text-align:left}
.more-observations{font-size:12px}.more-observations.mobile-only{display:none}
.risk-metric-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:7px;margin:8px 0}.risk-metric-grid>div{border:1px solid var(--line);border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:4px}.risk-metric-grid small{font-size:12px;color:var(--ink-soft,currentColor)}
.risk-detail{border-inline-start:3px solid var(--da-signal);padding:8px;color:var(--da-signal)}
.position-risk-focus:focus,.gap-evidence:focus,.evidence:focus{outline:2px solid var(--accent);outline-offset:2px}
@media(max-width:800px){.attention-list{grid-template-columns:minmax(0,1fr)}.attention-list:not(.all-observations) .priority:nth-child(n+2){display:none}.more-observations.mobile-only{display:inline-block}.attention-count{padding:6px}.attention-count strong{font-size:18px}.attention-count span{font-size:11px}.priority-reason{grid-column:1 / -1}}
.position-impact{display:block;margin-top:4px;color:var(--ink-soft,currentColor);font-size:.87em;font-weight:600}
.position-overview,.position-detail{font-size:13px;color:var(--ink-soft,currentColor)}
.position-detail{padding:6px 0 10px;border-bottom:1px solid var(--line)}
.link{text-align:right;text-decoration:underline;text-underline-offset:3px}
.evidence{padding:12px;overflow:auto;font-size:14px;border-radius:10px}
article{padding:9px 0;border-bottom:1px solid var(--line)}
@media(max-width:800px){
  button.analysis-row{grid-template-columns:minmax(0,1fr) minmax(0,auto);padding:12px 4px;gap:5px 8px;font-size:13px}
  .signal{text-align:right;align-items:flex-end}
  .reason{grid-column:1;min-width:0}
  .link{grid-column:2;text-align:right;white-space:nowrap}
  .decision{padding:10px}
}
@media(max-width:400px){
  button.analysis-row{grid-template-columns:minmax(0,1fr) minmax(0,45%);font-size:12px;gap:6px}
  .link{white-space:normal}
}
</style>
