<script setup>
import DisclosureEnd from './DisclosureEnd.vue';
import { computed } from 'vue';
import AnalysisStatus from './AnalysisStatus.vue';
import {checkStatus,relativeMultiple} from '../../utils/deepAnalysisDetailStatus.js';

const props=defineProps({row:{type:Object,required:true}});
const usable=computed(()=> (props.row.checks || []).filter(c=>c.hasData!==false && c.headlineValue
  && !['Not available','Unavailable'].includes(c.headlineValue) && (c.status!=='missing' || ['provider_observation','company_research'].includes(c.evidenceBasis))));
const comparisons=computed(()=>usable.value.filter(c=>c.comparison?.current>0 && c.comparison?.median>0).map(c=>c.comparison));
const chart=computed(()=>comparisons.value[0]||null);
const unit=n=>Number(n.toFixed(2)).toLocaleString('en-IN')+'x';
const rows=computed(()=>chart.value?[{symbol:chart.value.symbol,value:chart.value.current,current:true},
  ...chart.value.peers.slice(0,6)]:[]);
const max=computed(()=>Math.max(1,chart.value?.median||0,...rows.value.map(r=>r.value)));
const percent=n=>Math.max(0,Math.min(100,n/max.value*100))+'%';
const delta=computed(()=>chart.value?(chart.value.current/chart.value.median-1)*100:null);
const deltaText=computed(()=>delta.value==null?'':(delta.value>0?'+':delta.value<0?'−':'')+Math.abs(delta.value).toFixed(1)+'%');
const metricAlias=c=>{
  const id=c.id?.replace(/^research_(scored_)?/,'')||'';
  const byId={roe:'roe',roe_pct:'roe',roa:'roa',roa_pct:'roa',debtEquity:'debt',debt_to_equity:'debt',
    operatingMargin:'opm',opm_pct:'opm',interestCover:'interest',interest_coverage:'interest',
    ebitdaMargin:'ebitda',ebitda_margin_pct:'ebitda',roce:'roce',roce_pct:'roce',pb:'pb',
    pe:'pe',trailing_pe:'trailing_pe',forward_pe:'forward_pe'};
  return byId[id]||c.title.toLowerCase().replace(/[^a-z0-9]/g,'');
};
const shortTitle=c=>({'Return on equity':'ROE','Return on assets':'ROA','Return on capital employed':'ROCE',
  'Price Versus Business Value':'Valuation basis','Annual return on equity':'Annual ROE',
  'Net profit margin':'Net margin','Provider P/E':'P/E (basis unconfirmed)','Debt/equity':'Debt / equity'}[c.title]||c.title);
const metrics=computed(()=>{
  const selected=new Set(props.row.evidenceIds||[]);
  const sorted=usable.value.filter(c=>!c.comparison && (!chart.value || c.id!=='valuation'))
    .sort((a,b)=>Number(selected.has(b.id))-Number(selected.has(a.id)) || Number(Number.isFinite(b.score))-Number(Number.isFinite(a.score)));
  const seen=new Set(), out=[];
  const chartMetric=chart.value?.metric;
  for(const c of sorted) {
    const key=metricAlias(c);
    if(key===chartMetric || seen.has(key)) continue;
    if(key==='pe' && sorted.some(x=>metricAlias(x)==='trailing_pe')) continue;
    // A combined legacy P/E + P/B line is redundant with the individual ratios.
    if(c.id==='valuation' && sorted.some(x=>['pe','pb','trailing_pe'].includes(metricAlias(x)))) continue;
    seen.add(key);out.push(c);
  }
  return out;
});
const primary=computed(()=>metrics.value.slice(0,4));
const sourceName=s=>s==='YAHOO_LIVE_FUNDAMENTALS'?'Yahoo Finance':s==='TICKERTAPE'?'Tickertape':s||'Source not specified';
const evidenceGroups=computed(()=>{
  const groups=new Map();
  for(const c of usable.value) {
    const source=sourceName(c.source), period=c.period||'—', asOf=c.asOf||'—';
    const key=[source,period,asOf,c.sourceUrl||''].join('|');
    if(!groups.has(key))groups.set(key,{source,period,asOf,sourceUrl:c.sourceUrl,metrics:new Set()});
    groups.get(key).metrics.add(shortTitle(c));
  }
  return [...groups.values()].map(g=>({...g,metrics:[...g.metrics].join(', ')}));
});
function band(c){return checkStatus(c)!=='unknown';}
const relative=computed(()=>relativeMultiple(chart.value));
</script>

<template>
  <div class="research-panel">
    <section v-if="chart" class="comparison-card" :aria-label="chart.type==='history'?'Historical valuation comparison':'Peer valuation comparison'">
      <div class="comparison-head">
        <div>
          <span class="small">{{ chart.label }} · {{ chart.type==='peer'?(chart.partial?'Direct peer benchmark':'Peer median'):'Own median' }}</span>
          <div class="comparison-values"><strong>{{ unit(chart.current) }}</strong><span>vs {{ unit(chart.median) }}</span></div>
        </div>
        <div class="difference"><AnalysisStatus v-if="relative" :status="relative.status" :label="deltaText+' · '+relative.label"/><span>vs median · not fair value</span></div>
      </div>
      <div class="bar-chart" aria-label="Multiple comparison">
        <div v-for="item in rows" :key="item.symbol" class="bar-row" :class="{selected:item.current}">
          <span class="symbol">{{ item.symbol }}<span v-if="item.current" class="selected-dot" aria-label="Selected stock"/></span>
          <div class="track" aria-hidden="true">
            <div class="bar" :style="{width:percent(item.value)}"></div>
            <span class="median-marker" :style="{left:percent(chart.median)}"></span>
          </div>
          <strong>{{ unit(item.value) }}</strong>
        </div>
      </div>
      <div class="comparison-foot">
        <span><i class="legend-line"/> Median</span>
        <span>{{ chart.type==='peer' ? (chart.partial ? chart.peers.length+' direct peer(s) · Limited sample' : chart.peers.length+' industry peers') : chart.count+' prior months' }} · Relative, not fair value</span>
      </div>
    </section>

    <div v-if="primary.length" class="metric-grid" aria-label="Key metrics">
      <div v-for="metric in primary" :key="metric.id" class="metric">
        <span class="metric-label">{{ shortTitle(metric) }}</span>
        <strong class="metric-value">{{ metric.headlineValue }}</strong>
        <template v-if="band(metric)">
          <div class="mini-score"><div class="meter" aria-hidden="true"><div :data-da-status="checkStatus(metric)" :style="{width:Math.max(0,Math.min(100,metric.score))+'%'}"/></div>
            <AnalysisStatus :status="checkStatus(metric)" :label="metric.score+'/100'" :provisional="metric.provisional"/></div>
        </template>
        <AnalysisStatus v-else status="unknown" :label="metric.signal || 'Reported figure'"/>
      </div>
    </div>
    <details v-if="usable.length || row.method" class="research-disclosure">
      <summary>Evidence &amp; sources <span v-if="metrics.length>primary.length"> · +{{ metrics.length-primary.length }} metrics</span></summary>
      <div v-if="metrics.length>primary.length" class="additional-metrics">
        <div v-for="metric in metrics.slice(primary.length)" :key="metric.id"><span>{{ shortTitle(metric) }}</span><strong>{{ metric.headlineValue }} <AnalysisStatus :status="checkStatus(metric)" :label="band(metric)?metric.score+'/100':'Reported figure'" :provisional="metric.provisional"/></strong></div>
      </div>
      <div v-if="comparisons.length>1" class="additional-metrics">
        <div v-for="other in comparisons.slice(1)" :key="other.type+other.metric"><span>{{ other.label }} · {{ other.type==='history'?'Own history':'Peer comparison' }}</span><strong>{{ unit(other.current) }} vs {{ unit(other.median) }} <AnalysisStatus :status="relativeMultiple(other)?.status" :label="relativeMultiple(other)?.label"/></strong></div>
      </div>
      <div v-if="chart && chart.peers.length>6" class="additional-metrics">
        <div v-for="peer in chart.peers.slice(6)" :key="peer.symbol"><span>{{ peer.symbol }}</span><strong>{{ unit(peer.value) }}</strong></div>
      </div>
      <div class="source-list">
        <div v-for="(group,index) in evidenceGroups" :key="index" class="source">
          <span class="source-metric">{{ group.metrics }}</span>
          <span><a v-if="group.sourceUrl" :href="group.sourceUrl">{{ group.source }}</a><template v-else>{{ group.source }}</template></span>
          <span>{{ group.period }}<template v-if="group.asOf!=='—' && group.asOf!==group.period"> · {{ group.asOf }}</template></span>
        </div>
      </div>
      <details class="method">
        <summary>Calculation notes</summary>
        <p v-if="row.method">{{ row.method }}</p>
        <div v-for="metric in usable.filter(c=>c.plainMeaning || c.exampleSentence)" :key="metric.id" class="method-note">
          <strong>{{ shortTitle(metric) }}</strong>
          <p>{{ metric.plainMeaning }}</p>
          <p v-if="metric.exampleSentence">{{ metric.exampleSentence }}</p>
          <a v-if="metric.comparisonSourceUrl" :href="metric.comparisonSourceUrl">Comparison filing</a>
        </div>
      <DisclosureEnd/>
      </details>
    <DisclosureEnd/>
      </details>
  </div>
</template>

<style scoped>
.research-panel{display:grid;gap:12px;min-width:0;--rp-line:color-mix(in srgb,currentColor 14%,transparent);--rp-muted:color-mix(in srgb,currentColor 68%,transparent);--rp-accent:light-dark(#176c75,#66c9d3);font-variant-numeric:tabular-nums}
.comparison-card{border:1px solid var(--rp-line);border-radius:12px;padding:14px;background:color-mix(in srgb,currentColor 2.5%,transparent)}
.comparison-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}
.small,.metric-label,.comparison-foot,.difference span{font-size:12px;color:var(--rp-muted)}
.comparison-values{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.comparison-values strong{font-size:26px;letter-spacing:-.025em;line-height:1.2}
.comparison-values span{font-size:15px;color:var(--rp-muted)}
.difference{text-align:right;display:grid;gap:2px;white-space:nowrap}
.difference strong{font-size:20px;color:var(--rp-accent)}
.bar-chart{display:grid;gap:9px}
.bar-row{display:grid;grid-template-columns:minmax(78px,105px) minmax(0,1fr) 65px;align-items:center;gap:10px;font-size:12px}
.bar-row strong{text-align:right;white-space:nowrap}
.symbol{overflow-wrap:anywhere}
.selected .symbol,.selected strong{color:var(--rp-accent);font-weight:700}
.selected-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--rp-accent);margin-left:5px}
.track{height:9px;background:color-mix(in srgb,currentColor 8%,transparent);border-radius:5px;position:relative}
.bar{height:100%;border-radius:5px;background:color-mix(in srgb,currentColor 30%,transparent)}
.selected .bar{background:var(--rp-accent)}
.median-marker{position:absolute;top:-3px;bottom:-3px;border-left:1px dashed currentColor;opacity:.7}
.comparison-foot{display:flex;align-items:center;justify-content:space-between;gap:6px 12px;flex-wrap:wrap;margin-top:12px}
.legend-line{display:inline-block;vertical-align:middle;height:12px;margin-right:4px;border-left:1px dashed currentColor}
.metric-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.metric{border:1px solid var(--rp-line);border-radius:10px;padding:10px 12px;display:grid;gap:5px;min-width:0}
.metric-value{font-size:18px;line-height:1.25;overflow-wrap:anywhere;letter-spacing:-.01em}
.mini-score{display:flex;align-items:center;gap:6px;margin-top:2px;font-size:11px;white-space:nowrap}
.meter{height:4px;background:color-mix(in srgb,currentColor 12%,transparent);border-radius:3px;flex:1;overflow:hidden}
.meter>div{height:100%;background:var(--da-signal,currentColor);border-radius:3px}
.good{color:light-dark(#08764e,#6ed9a8)}.mixed{color:light-dark(#8b6417,#e4be72)}.caution{color:light-dark(#ac392c,#ff9e90)}
.research-disclosure{border-top:1px solid var(--rp-line);padding:9px 2px 0}
summary{cursor:pointer;font-size:13px;color:var(--rp-muted);font-weight:600;list-style-position:inside}
summary:focus-visible{outline:2px solid var(--rp-accent);outline-offset:3px}
.source-list,.additional-metrics{margin-top:10px;display:grid;gap:5px}
.source{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;border-bottom:1px solid var(--rp-line);padding:6px 0;font-size:12px;line-height:1.35}
.source span{overflow-wrap:anywhere;color:var(--rp-muted)}
.source .source-metric{color:inherit;font-weight:600}
.additional-metrics>div{display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid var(--rp-line);padding:6px 0;font-size:13px}
.method{margin-top:10px;font-size:12px;color:var(--rp-muted)}
.method p{margin:4px 0;line-height:1.45}.method-note{margin:8px 0}
@media(max-width:760px){.metric-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.source{grid-template-columns:1fr 1fr}.source span:last-child{grid-column:1/-1}}
@media(max-width:400px){.comparison-card{padding:10px}.bar-row{grid-template-columns:minmax(60px,80px) minmax(0,1fr) 52px;gap:6px}.metric-value{font-size:16px}.comparison-values strong{font-size:23px}.comparison-foot{font-size:11px}}
</style>
