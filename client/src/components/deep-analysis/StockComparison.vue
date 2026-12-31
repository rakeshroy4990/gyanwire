<script setup>
import DisclosureEnd from './DisclosureEnd.vue';
import { ArrowLeft, BriefcaseBusiness, ChartNoAxesColumn, ListOrdered, PieChart, RefreshCw, Search, X } from '@lucide/vue';
import ComparisonStress from './ComparisonStress.vue';
import { jointRisk } from '../../utils/comparisonRisk.js';
import { fetchStock10YAnalytics } from '../../services/analytics.service.js';
import { analysisAvailability } from '../../utils/deepAnalysisAvailability.js';
import ComparisonSplit from './ComparisonSplit.vue';
import {allocate} from '../../utils/comparisonAllocation.js';
import ComparisonDecision from './ComparisonDecision.vue';
import ComparisonRanks from './ComparisonRanks.vue';
import {useComparisonDividends} from '../../composables/useComparisonDividends.js';
import { chooseOne, assessPurchase, rankStocks } from '../../utils/stockComparison.js';
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { resolveAnalyticsSymbol } from '../../services/analytics.service.js';
import { useStockComparison, sameEquity } from '../../composables/useStockComparison.js';
import { peerRefreshPending } from '../../utils/peerRefreshPolling.js';

const props = defineProps({initial:Object, holdings:Array, years:Number, savedAt:[String,Number], planFor:Function, hiddenValues:Boolean,base:Number,cash:Number,profile:String,conflict:Boolean,portfolio:Object});
const emit = defineEmits(['back','analyse','ready']);
const { rows, notice, add, remove, clear, retry, refresh } = useStockComparison(() => props.years);
add(props.initial);
watch(() => [props.years, props.savedAt], refresh);
const ready = computed(() => rows.filter(r => r.state === 'ready'));
const updatingPeers=computed(()=>ready.value.filter(r=>r.data?.peers?.some(peerRefreshPending)).length);
const dividendQuotes=useComparisonDividends(()=>ready.value);
const analyses = computed(() => ready.value.map(({listing,data}) => ({
  ...data, listing, plan:props.planFor(data.stock, listing, data.peers, data.brief)
})));
const ranked = computed(()=>rankStocks(analyses.value.map(a=>({...a,held:held(a.stock),holding:props.holdings.find(h=>sameEquity(h,a.stock)&&h.exchange===a.stock.exchange),portfolio:props.portfolio}))));
const complete = computed(()=>rows.length>=2 && ready.value.length===rows.length);
const mode=ref('Rank all');
const liveSizing=import.meta.env.VITE_COMPARISON_PERSONAL_SIZING==='true';
const riskProfile=defineModel('riskStyle',{type:String,default:'balanced'});
const now=ref(Date.now());
watch(()=>props.initial,listing=>{
  if (!rows.length && listing?.symbol) add(listing);
});
const clock=setInterval(()=>now.value=Date.now(),15000);
onUnmounted(()=>clearInterval(clock));
const budget=ref(100000);
const simulate=ref(false);
const simBase=ref(100000);
const simCash=ref(100000);
const reserve=ref(150);
const positions=ref({});
const base=computed(()=>simulate.value?simBase.value:props.base);
const cash=computed(()=>simulate.value?simCash.value:props.cash);
function simulatedHolding(stock) {
  const quantity=positions.value[stock.symbol] || 0;
  return quantity>0 ? {symbol:stock.symbol,exchange:stock.exchange,isin:stock.isin,quantity,price:stock.currentQuote?.price} : null;
}
const scenario=computed(()=>!simulate.value ? ranked.value : rankStocks(analyses.value.map(a=>({
  ...a,held:!!simulatedHolding(a.stock),holding:simulatedHolding(a.stock),portfolio:{totalValue:base.value},simulated:true,plan:props.planFor(a.stock,a.listing,a.peers,a.brief,{base:base.value,cash:cash.value,
    holding:simulatedHolding(a.stock),savedAt:new Date(now.value).toISOString()})
}))));
const reviewed=computed(()=>scenario.value.map(row=>{
  const existing=simulate.value ? (positions.value[row.symbol]||0)*(row.available.quote?.price||0) :
    props.holdings.filter(h=>sameEquity(h,row.stock)).reduce((sum,h)=>sum+h.value,0);
  return {...assessPurchase(row,{base:base.value,cash:cash.value,conflict:!simulate.value && props.conflict,
    savedAt:simulate.value?new Date(now.value).toISOString():props.savedAt,now:Math.max(now.value,row.loaded),
    budget:Math.min(budget.value,cash.value)-reserve.value,exposure:()=>existing}),existing};
}));
const loss=ref('');
const extra=ref([]);
const fetching=ref(false);
const failures=ref([]);
let background;
function resetRisk(){
  background?.abort();
  extra.value=[];
  failures.value=[];
  fetching.value=false;
}
watch(()=>[props.savedAt,props.years,...rows.map(r=>r.data?.stock)],(next,previous)=>{
  if(next.length!==previous.length || next.some((value,i)=>value!==previous[i])) resetRisk();
},{flush:'sync'});
onUnmounted(resetRisk);
const missing=computed(()=>props.holdings.filter(h=>!ranked.value.some(r=>sameEquity(h,r.stock))));
async function loadExposures(){
  const previous=extra.value;
  resetRisk();
  extra.value=previous;
  const request=background=new AbortController();
  const queue=missing.value.filter(h=>!extra.value.some(r=>sameEquity(h,r.stock)));
  fetching.value=true;
  async function worker(){
    while(queue.length && !request.signal.aborted){
      const h=queue.shift();
      try{
        const stock=await fetchStock10YAnalytics(h.symbol,props.years,h,request.signal);
        if(request.signal.aborted)return;
        if(!h.exchange || stock.exchange!==h.exchange || !stock.isin || !h.isin || analysisAvailability(stock,h).restricted) throw Error();
        extra.value.push({symbol:h.symbol,stock,existing:h.value,drawdown:stock.maxDrawdownPct});
      }catch{if(!request.signal.aborted) failures.value.push(h.symbol);}
    }
  }
  await Promise.all([worker(),worker(),worker()]);
  if(!request.signal.aborted)fetching.value=false;
}
const partial=computed(()=>simulate.value || missing.value.length!==extra.value.length || props.conflict);
const risk=computed(()=>jointRisk([...reviewed.value,...(partial.value?[]:extra.value)],base.value));
const problems=computed(()=>[
  ...(!simulate.value && !liveSizing?['Personal sizing is off pending historical validation. Use Simulate to explore a split.']:[]),
  ...(!simulate.value && partial.value?['Portfolio coverage incomplete. Check all holdings or use simulation.']:[]),
  ...risk.value.errors
]);
const candidates=computed(()=>reviewed.value.map(r=>{
  const limits={...r.limits};
  const reasons=[...r.reasons];
  if(problems.value.length) reasons.push('Joint risk unresolved');
  for(const g of risk.value.groups.filter(g=>g.symbols.includes(r.symbol)))limits[g.label]=g.room;
  if(loss.value!=='')limits['Scenario limit']=loss.value*5;
  const room=Math.min(r.room,...Object.values(limits));
  if(!reasons.length && !(room>=r.price*r.lot)) reasons.push('Insufficient room under '+Object.keys(limits).filter(k=>limits[k]===room).join(', '));
  return {...r,room,reasons,limits};
}));
const validMoney=v=>Number.isFinite(v)&&v>=0&&v<=1e11&&Math.abs(v-Number(v.toFixed(2)))<1e-8;
const valid=computed(()=>validMoney(budget.value)&&budget.value>0&&validMoney(reserve.value)&&(loss.value===''||validMoney(loss.value))&&
  (!simulate.value || (validMoney(base.value)&&base.value>0&&validMoney(cash.value)&&
    candidates.value.every(r=>!positions.value[r.symbol] || (Number.isInteger(positions.value[r.symbol])&&positions.value[r.symbol]>0&&r.price>0)) &&
    candidates.value.reduce((sum,r)=>sum+r.existing,0)<=base.value)));
const allocation=computed(()=>{
  const winner=chooseOne(candidates.value).winner;
  const pool=mode.value==='Choose one' ? (winner?[winner]:[]) : candidates.value;
  return allocate(pool,{budget:budget.value,cash:cash.value,reserve:reserve.value,groups:risk.value.groups,loss:loss.value});
});
watch(()=>rows.map(r=>r.listing.symbol),symbols=>{
  for(const name of Object.keys(positions.value)) if(!symbols.includes(name)) delete positions.value[name];
});
const query = ref('');
const options = ref([]);
const index = ref(-1);
const field = ref(null);
const message = ref('');
let timer, controller;
function close() {
  clearTimeout(timer);
  controller?.abort();
  options.value = [];
  message.value = '';
  index.value = -1;
}
function outside(e) { if (!field.value?.contains(e.target)) close(); }
onMounted(() => {
  document.addEventListener('pointerdown', outside);
  emit('ready');
});
onUnmounted(() => { close(); document.removeEventListener('pointerdown', outside); });
function search() {
  close();
  const q = query.value.trim();
  if (q.length < 3) return;
  message.value='Searching…';
  const request = controller = new AbortController();
  timer = setTimeout(async () => {
    try {
      const result = await resolveAnalyticsSymbol(q, request.signal);
      if (request.signal.aborted) return;
      options.value = result.matches || [];
      message.value = options.value.length ? '' : 'No matching stocks';
    } catch { if (!request.signal.aborted) message.value='Search unavailable. Try again.'; }
  },200);
}
function pick(item) {
  close();
  if (!item.exchange && !item.listingId) { notice.value='Choose a specific NSE or BSE listing.'; return; }
  add(item);
  query.value='';
}
function move(step) {
  const n=options.value.length;
  if (n) index.value = index.value < 0 ? (step > 0 ? 0 : n-1) : (index.value+step+n)%n;
  requestAnimationFrame(() => field.value?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'}));
}
const held = item => props.holdings.some(h => sameEquity(h,item));
</script>
<template>
<section class="stock-comparison deep-card" aria-label="Stock comparison">
  <div class="comparison-controls">
  <div class="line heading">
    <button class="plain" @click="$emit('back')"><ArrowLeft :size="16"/>Back</button>
    <strong>Compare stocks</strong>
    <span class="count">{{ rows.length }}/10</span>
    <button v-if="rows.length" class="plain clear" @click="clear(); close(); query=''">Clear</button>
    <button class="plain refresh" v-if="rows.length" @click="refresh" aria-label="Refresh" title="Refresh data"><RefreshCw :size="16"/></button>
  </div>
  <label class="search-label" for="comparison-stock-search">Search and add stocks</label>
  <div ref="field" class="lookup" @focusout="!field?.contains($event.relatedTarget) && close()">
    <Search class="search-icon" :size="17" aria-hidden="true"/>
    <input id="comparison-stock-search" v-model="query" type="search" autocomplete="off" role="combobox" aria-label="Add stock" aria-autocomplete="list" aria-controls="compare-list"
      :aria-expanded="!!options.length" :aria-activedescendant="index<0 ? undefined : 'cmp'+index"
      placeholder="Search ticker, company, ISIN or BSE code" maxlength="80" @input="search" @focus="search"
      @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.esc="close"
      @keydown.enter.prevent="options[index] && pick(options[index])">
    <div v-if="options.length" id="compare-list" role="listbox">
      <button v-for="(o,i) in options" :id="'cmp'+i" :key="i" role="option" :aria-selected="index===i"
        @mousedown.prevent @click="pick(o)">{{ o.symbol }} · {{ o.exchange }} {{ o.series }} {{ o.bseCode }} {{ o.companyName }} {{ held(o)?'· Held':'' }}</button>
    </div>
    <span v-if="message" class="notice" role="status">{{ message }}</span>
  </div>
  </div>
  <details class="portfolio" v-if="holdings.length">
    <summary><BriefcaseBusiness :size="16"/>Add from holdings</summary>
    <div class="line holding-list">
      <button v-for="h in holdings" :key="h.symbol" @click="add(h)"
        :disabled="rows.some(r=>sameEquity(r.data?.stock || r.listing,h))">{{ h.symbol }} {{ h.exchange }}</button>
    </div>
    <DisclosureEnd/>
  </details>
  <div class="line shortlist" v-if="rows.length">
    <button class="chip" v-for="r in rows" :key="r.listing.symbol + r.listing.exchange + r.listing.listingId"
      :aria-label="'Remove '+r.listing.symbol" @click="remove(r)">
      {{ r.listing.symbol }} <small>{{ r.data?.stock.exchange || r.listing.exchange }}</small><X :size="14"/>
    </button>

  </div>
  <div v-if="rows.length<2" class="prompt">
    <strong>{{ rows.length?'Add one more stock':'Select stocks to compare' }}</strong>
    <span>Choose 2–10 companies from search or your holdings.</span>
  </div>
  <span role="status" :class="{sr:ready.length===rows.length}">{{ ready.length }} of {{ rows.length }} analysed</span>
  <span v-if="updatingPeers" class="notice" role="status">Updating peer fundamentals for {{ updatingPeers }} stock(s) in the background.</span>
  <span v-if="notice" role="alert">{{ notice }}</span>
  <div v-for="r in rows.filter(x=>x.error)" :key="r.listing.symbol" role="alert">
    {{ r.listing.symbol }} · {{ r.error }} <button @click="retry(r)">Retry {{ r.listing.symbol }}</button>
  </div>
  <div class="toolbar">
    <div class="modes"><button v-for="(icon,m) in {'Rank all':ListOrdered,'Choose one':ChartNoAxesColumn,'Split my money':PieChart}"
      :key="m" :aria-pressed="mode===m" @click="mode=m"><component :is="icon" :size="16" aria-hidden="true"/>{{ m }}</button></div>
  <label>Risk profile <select v-model="riskProfile"><option value="careful">Careful · 8% cap</option><option value="balanced">Balanced · 12% cap</option><option value="growth">Growth · 16% cap</option></select></label>
  </div>
  <template v-if="mode!=='Rank all'">
    <div class="line"><button :aria-pressed="!simulate" @click="simulate=false">Use Kite portfolio</button><button :aria-pressed="simulate" @click="simulate=true">Simulate</button></div>
    <small v-if="!simulate">Long-term equity research · {{ profile }} · Kite holdings at market value · Cash {{ hiddenValues?'•••':cash==null?'Unavailable':'₹'+cash.toLocaleString('en-IN') }} · Synced {{ savedAt || 'Unknown' }}</small>
    <div class="amounts">
    <label>New investment (₹)<input v-if="!hiddenValues" v-model.number="budget" type="number" min="0" step="0.01"><span v-else> ••• · Show values to edit</span></label>
    <label v-if="!hiddenValues">Estimated charge reserve (₹)<input type="number" min="0" v-model.number="reserve"></label>
    <label v-if="!hiddenValues">Optional maximum loss on new buys in a 20% fall (₹)<input type="number" min="0" v-model.number="loss" placeholder="No scenario limit"></label>
    </div>
    <fieldset v-if="simulate">
      <legend>Simulation · selected equities only</legend>
      <p>Use the portfolio value as the sizing base. Cash is a spending limit and is never added to that base.</p>
      <template v-if="!hiddenValues">
        <label>Portfolio value (₹)<input type="number" v-model.number="simBase"></label>
        <label>Available cash (₹)<input type="number" v-model.number="simCash"></label>
        <label v-for="r in ranked" :key="r.symbol">{{ r.symbol }} existing shares<input type="number" min="0" placeholder="0" v-model.number="positions[r.symbol]"></label>
      </template>
    </fieldset>
    <small>Experimental · Long-term research only · Deep Analysis v1 · Risk policy v1</small>
    <template v-if="complete">
      <button v-if="!simulate && missing.length && missing.length!==extra.length" :disabled="fetching" @click="loadExposures">{{ fetching?'Checking':failures.length?'Retry':'Check' }} {{ missing.length }} other holdings · {{ extra.length }} loaded</button>
      <p v-if="failures.length && !simulate">Unavailable · {{ failures.join(', ') }}</p>
      <p v-if="problems.length && !hiddenValues" role="status">⚠ {{ problems.join(' · ') }}</p>
    </template>
    <p v-if="hiddenValues" role="status">Personal allocation and risk results hidden.</p>
    <p v-else-if="!valid" role="alert">Check budget, cash, reserve and portfolio exposures.</p>
    <ComparisonSplit v-else-if="complete && mode==='Split my money'" :allocation="allocation" :base="base" :rows="candidates" :hidden-values="hiddenValues"/>
    <ComparisonDecision v-else-if="complete" :allocation="allocation" :rows="candidates" :hidden-values="hiddenValues"/>
    <ComparisonStress v-if="complete && valid && !hiddenValues" :risk="risk" :base="base" :orders="allocation.orders" :partial="partial" :hidden-values="hiddenValues"/>
  </template>
  <ComparisonRanks v-if="rows.length>=2" :rows="simulate && mode!=='Rank all'?scenario:ranked" :complete="complete" :hidden-values="hiddenValues" :dividend-quotes="dividendQuotes" :conflict="!(simulate && mode!=='Rank all') && conflict" @analyse="$emit('analyse',$event)" />
</section>
</template>
<style scoped>
.stock-comparison{display:grid;gap:14px;min-width:0;overflow:visible;overflow-wrap:anywhere;font-size:14px;color:var(--ink);font-variant-numeric:tabular-nums}
.stock-comparison>*{min-width:0}
.line,.toolbar,.modes,button,summary{display:flex;align-items:center;gap:8px}
.line,.toolbar{flex-wrap:wrap}
.comparison-controls{position:sticky;top:var(--header-block,0px);z-index:7;display:grid;gap:6px;min-width:0;background:var(--surface,Canvas);border:1px solid var(--line);border-radius:12px;padding:10px;box-shadow:0 2px 8px #0001}
.heading{min-width:0;padding-bottom:4px}
.search-label{font-size:13px;font-weight:650;color:var(--ink-soft)}
.heading strong{font-size:19px;letter-spacing:-.4px}
.count,.chip small{font-size:12px;background:var(--canvas-lift);padding:3px 7px;border-radius:6px;color:var(--ink-soft)}
button,input,select,summary{font:inherit;color:inherit;cursor:pointer;box-sizing:border-box}
button,input,select,.portfolio summary{padding:8px 12px;background:var(--surface);border:1px solid var(--line,#8886);border-radius:10px;min-height:38px}
button{justify-content:center;font-weight:600}
button:disabled{opacity:.55;cursor:default}
.plain{background:none;border:none;padding:5px 8px;color:var(--ink-soft);min-height:34px}
.heading .plain:first-child{border-right:1px solid var(--line);border-radius:0;padding-left:0;padding-right:14px;margin-right:5px}
.clear{margin-left:auto}
button:enabled:hover,.portfolio summary:hover,[role=option][aria-selected=true]{background:var(--accent-soft);color:var(--accent-text)}
input{width:100%;min-width:0;cursor:text}
input:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.lookup{position:relative;min-width:0}
.lookup input,.portfolio summary{height:42px}
.lookup input{display:block;padding-left:38px;border-color:var(--line,#8886);background:var(--canvas-lift,var(--surface,Canvas));min-height:44px}
.lookup input::placeholder{color:var(--ink-soft);opacity:1}
.search-icon{position:absolute;top:12px;left:13px;color:var(--ink-soft)}
[role=listbox]{position:absolute;z-index:10;width:100%;box-sizing:border-box;background:var(--surface,Canvas);color:var(--ink,CanvasText);max-height:min(250px,35dvh);overflow:auto;box-shadow:0 8px 22px #0002;border:1px solid var(--line);border-radius:12px;top:49px}
[role=option]{display:block;width:100%;text-align:left;border:0;font-size:13px}
.portfolio summary{scroll-margin-top:calc(var(--header-offset,0px) + 140px);color:var(--accent-text);width:fit-content;font-weight:600}
.holding-list{max-height:180px;overflow:auto;padding-top:8px}
.holding-list button,.chip{font-size:13px;min-height:34px;padding:5px 10px}
.chip{border-radius:20px;background:var(--accent-soft);color:var(--accent-text);border-color:transparent}
.chip small{background:var(--surface);font-size:11px;padding:2px 5px}
.prompt{display:grid;gap:4px;padding:16px;background:var(--canvas-lift);border-radius:12px}
.prompt span,.notice,small,.toolbar label{font-size:13px;color:var(--ink-soft)}
.toolbar{justify-content:space-between;border-top:1px solid var(--line);padding-top:12px}
.toolbar select{margin-left:6px;font-weight:600;color:var(--ink)}
.modes{background:var(--canvas-lift);padding:4px;border-radius:12px;gap:3px}
.modes button{border:none;background:transparent;min-height:34px;color:var(--ink-soft)}
[aria-pressed=true],.modes button[aria-pressed=true],.modes button[aria-pressed=true]:hover{background:var(--accent-text,#08796d);color:var(--canvas,white)}
fieldset,.amounts{min-width:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:12px}
fieldset{border:1px solid var(--line);border-radius:12px}
fieldset p{grid-column:1/-1;margin:0}
.amounts label,fieldset label{display:flex;flex-direction:column;justify-content:flex-end;gap:6px;font-size:13px}
.sr{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}
@media(max-width:650px){
  .stock-comparison{padding:12px;gap:10px;font-size:13px}
  .heading strong{font-size:15px}.heading{gap:4px}.heading .plain{padding:3px 5px}.heading .count{padding:2px 4px;font-size:11px}
  .comparison-controls{padding:8px;gap:4px}
  .portfolio summary{height:auto;border:0;padding:4px;min-height:32px}
  .toolbar{position:static;background:var(--surface,Canvas);z-index:2;gap:6px;padding-block:6px}
  .toolbar label{margin-left:auto}
  .toolbar select{min-height:32px;padding:4px}
  .modes{width:100%}
  .modes button{flex:1;min-height:42px;padding:4px;font-size:12px}
  .modes svg{display:none}
  .heading .plain:first-child{padding-right:6px;margin-right:0}
  .chip{gap:5px;font-size:12px}
  .shortlist{gap:5px}
}
@media(max-height:500px){.comparison-controls{position:static}.portfolio summary{scroll-margin-top:var(--header-offset,0px)}}
</style>
