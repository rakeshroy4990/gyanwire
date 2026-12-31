<script setup>
import DisclosureEnd from './DisclosureEnd.vue';
import SectionExit from './SectionExit.vue';
import { nextTick, computed, ref, watch } from 'vue';
import AnalysisStatus from './AnalysisStatus.vue';
import { ratingStatus } from '../../utils/deepAnalysisStatus.js';
import { comparisonScorecard } from '../../utils/comparisonScorecard.js';
import ComparisonScorecard from './ComparisonScorecard.vue';
const props=defineProps({rows:Array,complete:Boolean,hiddenValues:Boolean,dividendQuotes:Map,conflict:Boolean});
defineEmits(['analyse']);
const sort=ref('rank');
const pair=ref([]);
watch(()=>props.rows, rows=>{
  const kept=pair.value.filter(s=>rows.some(r=>r.symbol===s));
  if (kept.length!==pair.value.length) pair.value=kept;
});
watch(()=>props.hiddenValues, hidden=>{ if (hidden && sort.value==='weight') sort.value='rank'; });
watch(pair,async values=>{
  if (values.length===2) {
    await nextTick();
    sheet.value?.querySelector('button')?.focus();
  }
});
const sheet=ref(null);
const rankRoot=ref(null);
async function closePair() {
  const selectedSymbols = [...pair.value];
  pair.value=[];
  await nextTick();
  const checkbox = Array.from(rankRoot.value?.querySelectorAll('input[type=checkbox]') || []).find(el=>selectedSymbols.includes(el.value));
  checkbox?.focus({preventScroll:true});
  checkbox?.scrollIntoView({block:'center'});
}
const selected=computed(()=>pair.value.map(s=>props.rows.find(r=>r.symbol===s)).filter(Boolean));
const groups=computed(()=>{
  const buckets=new Map();
  for(const row of props.rows){
    const key=row.rank?'verified':row.researchGroup || 'unranked';
    if(!buckets.has(key)) buckets.set(key,{key,title:row.rank?'Verified ranking':
      row.researchGroup ? row.researchLabel+' · comparable checks' : 'No common rating basis',members:[]});
    buckets.get(key).members.push(row);
  }
  return [...buckets.values()].map(g=>{
    if(sort.value!=='rank') g.members.sort((a,b)=>(b[sort.value]??-Infinity)-(a[sort.value]??-Infinity));
    return g;
  });
});
const ordered=computed(()=>groups.value.flatMap(g=>g.members));
const matrix=computed(()=>comparisonScorecard(ordered.value,{complete:props.complete,hidden:props.hiddenValues,conflict:props.conflict,dividendQuotes:props.dividendQuotes}));
const metricCell=(r,id)=>matrix.value.find(m=>m.id===id)?.cells[ordered.value.indexOf(r)]||{label:'Unavailable',status:'unknown'};
const pct=n=>Number.isFinite(n)?n.toFixed(1)+'%':'Unavailable';
const coverage=r=>r.verifiedCoverage?.coverageApplicable ? r.verifiedCoverage.coverageUsed+' / '+r.verifiedCoverage.coverageApplicable : 'Unavailable';
const displayScore=r=>r.score ?? r.researchScore;
const displayKind=r=>r.rank?'Verified overall':r.researchLabel;
const oneDecimal=n=>Number.isFinite(n)?n.toFixed(1):'—';
const lead=g=>{
  if(!props.complete || g.members.length<2 || g.key==='verified' || g.key==='unranked')return null;
  const ranked=[...g.members].sort((a,b)=>b.researchScore-a.researchScore);
  const top=ranked.filter(r=>r.researchRank===1);
  return top.length>1 ? top.map(r=>r.symbol).join(' & ')+' tied at '+top[0].researchScore+'/100'
    : ranked[0].symbol+' leads '+ranked[1].symbol+' by '+(ranked[0].researchScore-ranked[1].researchScore)+' points';
};
const metricRows=computed(()=>{
  const checks=selected.value.map(r=>r.plan?.healthChecks || []);
  return [...new Set(checks.flat().map(c=>c.id))].map(id=>checks.map(list=>list.find(c=>c.id===id)));
});
</script>
<template>
<div v-if="rows.length" ref="rankRoot" class="ranks">
  <div class="bar">
    <strong v-if="complete && rows[0].rank" class="leader">Highest rated · {{ rows.filter(r=>r.rank===1).map(r=>r.symbol).join(' and ') }} · {{ rows[0].score }}/100</strong>
    <strong v-else>{{ complete?'Research only':'Waiting for results' }}</strong>
    <label>Sort by <select v-model="sort"><option value="rank">Score rank</option><option value="drawdown">Smallest drawdown</option>
      <option value="volatility">Highest volatility</option><option v-if="!hiddenValues" value="weight">Largest holding</option></select></label>
  </div>
  <p class="guide" v-if="!complete">Resolve pending results to see the final ranking.</p>
  <p class="guide" v-else-if="!rows[0].rank">Full company ratings are unavailable. Research ranks compare stocks with the same scoring method and available checks. Buying advice remains paused.</p>
  <p class="guide" v-else>{{ rows.filter(r=>r.rank).length }} of {{ rows.length }} rated using industry-specific checks. Scores use industry-specific weights.</p>
  <ComparisonScorecard :rows="ordered" :matrix="matrix" :complete="complete" :hidden-values="hiddenValues" :dividend-quotes="dividendQuotes" :conflict="conflict"/>
  <template v-for="g in groups" :key="g.key">
    <div class="group-heading"><h4>{{ g.title }}</h4><span v-if="lead(g)" class="lead">{{ lead(g) }}</span></div>
    <article :class="{first:complete && r.rank===1}" v-for="r in g.members" :key="r.stock.listingId||r.symbol">
      <div class="grid">
        <div class="name"><strong>{{ complete && (r.rank || r.researchRank) ? '#'+(r.rank || r.researchRank) : '' }} {{ r.symbol }}</strong> · {{ r.stock.exchange }}
          <small>{{ r.stock.companyName }} {{ r.held?'· Held':'' }}</small></div>
        <div class="score"><small>{{ displayKind(r) || 'Rating' }}</small><template v-if="displayScore(r)!=null"><AnalysisStatus :status="ratingStatus(displayScore(r))" :label="displayScore(r)+'/100'" :provisional="r.researchScore!=null"/><div class="meter" :data-da-status="ratingStatus(displayScore(r))"><i :style="{width:displayScore(r)+'%'}"/></div></template><template v-else><AnalysisStatus status="unknown" :label="r.limited"/></template>
          <small v-if="complete && r.researchRank">Research rank {{ r.researchRank }} of {{ r.researchCount }}</small><small v-else-if="r.researchScore!=null && complete">No comparable rank</small></div>
        <div><small>Verified checks</small>{{ coverage(r) }}<small v-if="r.researchScore!=null">Full rating unavailable</small></div>
        <div><small>Valuation</small>{{ r.fact?.valuation ? r.fact.valuation.label+' '+r.fact.valuation.value.toFixed(2)+'×' : 'Unavailable' }}</div>
        <div><small>Drawdown</small><AnalysisStatus :status="metricCell(r,'drawdown').status" :label="metricCell(r,'drawdown').label"/></div>
        <div><small>Volatility</small><AnalysisStatus :status="metricCell(r,'volatility').status" :label="metricCell(r,'volatility').label"/></div>
        <div><small>Weight / exposure</small><AnalysisStatus :status="metricCell(r,'exposure').status" :label="metricCell(r,'exposure').label"/><small v-if="!hiddenValues">{{ metricCell(r,'exposure').detail }}</small></div>
      </div>
      <div v-if="r.breakdown" class="score-explanation">
        <div class="basis-title"><strong>What makes up {{ displayScore(r) }}/100?</strong><small v-if="r.researchScore!=null">{{ r.breakdown.kind==='market'?'Price history & risk only':r.breakdown.kind==='core'?'Market + common financial metrics':r.breakdown.kind==='limited_metric'?'Single financial metric only':r.breakdown.kind==='limited_growth'?'Business growth only':r.breakdown.kind==='limited_market'?'Available market checks only':'Includes provisional provider data' }}</small></div>
        <div v-for="stage in r.breakdown.stages" :key="stage.label" class="stage">
          <div class="stage-title">{{ stage.label }} · <AnalysisStatus :status="ratingStatus(stage.score)" :label="stage.score+'/100'" :provisional="r.researchScore!=null"/> <span v-if="r.breakdown.stages.length>1"> · {{ stage.share }}% of rating</span><span v-if="r.breakdown.kind==='market' || r.breakdown.kind==='core'"> · {{ stage.factors.length }}/{{ stage.label==='Market checks'?5:3 }} scored</span></div>
          <div class="factors">
            <div v-for="f in (r.breakdown.kind==='market' || r.breakdown.kind==='core' ? stage.factors : [...stage.factors].sort((a,b)=>b.weightPct-a.weightPct).slice(0,5))" :key="f.id" class="factor"><small>{{ f.title }}</small><AnalysisStatus :status="ratingStatus(f.score)" :label="f.score+'/100'" :provisional="f.provisional || r.researchScore!=null"/><small>{{ oneDecimal(f.weightPct) }}% weight</small></div>
          </div>
          <small v-if="stage.factors.length>5">Top 5 by weight · all {{ stage.factors.length }} factors in the calculation below</small>
        </div>
        <p v-if="r.breakdown.capReason" class="caveat"><AnalysisStatus status="mixed" label="Rating cap"/> {{ r.breakdown.capReason }}<template v-if="r.breakdown.beforeCap!==r.breakdown.score"> Score reduced from {{ r.breakdown.beforeCap }} to {{ r.breakdown.score }}.</template></p>
        <details class="math"><summary>See exact scoring calculation</summary>
          <template v-for="stage in r.breakdown.stages" :key="stage.label">
            <p><strong>{{ stage.label }}</strong> · Weighted average {{ oneDecimal(stage.rawScore) }} → {{ stage.score }}/100</p>
            <div class="factor-table"><table><thead><tr><th>Factor / evidence</th><th>Score</th><th>Weight</th><th>Points</th></tr></thead><tbody><tr v-for="f in stage.factors" :key="f.id"><td>{{ f.title }}<small>{{ f.evidence }} {{ f.period }} <span v-if="f.provisional">· Provider</span></small><small>{{ f.meaning }}</small></td><td><AnalysisStatus :status="ratingStatus(f.score)" :label="String(f.score)" :provisional="f.provisional || r.researchScore!=null"/></td><td>{{ oneDecimal(f.weightPct) }}%</td><td>{{ oneDecimal(f.points) }}</td></tr></tbody></table></div>
          </template>
          <p v-if="r.breakdown.stages.length>1">{{ r.breakdown.stages.map(s=>s.score+' × '+s.share+'%').join(' + ') }} → {{ r.breakdown.score }}/100</p>
          <p>Weights are normalized over scored factors in each group. Points are score × weight, displayed rounded.</p>
          <p v-if="r.breakdown.missing?.length">Excluded checks: {{ r.breakdown.missing.join(', ') }}.</p>
        <DisclosureEnd/>
      </details>
      </div>
      <p v-if="r.researchScore!=null || !r.rank" class="caveat">{{ r.plan?.overallRating?.summary }} <template v-if="r.breakdown?.kind==='market'">Company financials and valuation are excluded from this research score.</template></p>
      <div class="bar">
        <label><input type="checkbox" v-model="pair" :value="r.symbol" :disabled="pair.length>=2 && !pair.includes(r.symbol)"> Compare {{ r.symbol }}</label>
        <AnalysisStatus :status="hiddenValues?'unknown':r.plan?.actionAdviceBlocked?'mixed':'info'" :label="hiddenValues?'Personal action hidden':r.plan?.actionAdviceBlocked?'Advice paused':r.plan?.action?.badge || 'Research only'"/>
        <button class="analysis" @click="$emit('analyse',r.listing)">Analyse {{ r.symbol }}</button>
      </div>
      <details><summary>Evidence · {{ r.stock.end_date || 'No history date' }}</summary>
        <p>{{ r.available.history }} · {{ r.stock.source }} · {{ r.plan?.overallRating?.basisNote }}</p>
        <p v-if="r.fact?.valuation">{{ r.fact.valuation.label }} · {{ r.fact.valuation.source }} · {{ r.fact.valuation.observation }}</p>
        <p>{{ r.standing?.statusLabel }} · {{ r.standing?.peerCount??0 }} comparable · {{ r.standing?.directCount??'Unknown' }} direct · {{ r.standing?.relatedCount??'Unknown' }} related</p>
        <p>Own valuation history · {{ r.own?.reason || 'Insufficient dated observations' }}</p>
        <p>Dividend yield · {{ r.dividend ? pct(r.dividend.value)+' · '+r.dividend.period+' · '+r.dividend.source : 'Unavailable' }}</p>
        <p>One-year trend only · {{ pct(r.trend?.pct) }} · Low confidence</p>
        <p v-if="r.targets?.status==='ready' && !r.targets.historicalOnly">Analyst estimates · {{ r.targets.asOf }} · {{ r.targets.figures.map(f=>f.label+' '+f.value).join(' · ') }}</p>
        <p v-else>No eligible dated analyst range</p>
        <p v-for="c in r.plan?.healthChecks" :key="c.id">{{ c.title }} · {{ c.headlineValue || c.statusLabel || 'Missing' }} · {{ c.score==null?(c.hasData?'Reported figure':'Evidence needed'):c.score+'/100' }} {{ c.period }}</p>
        <p v-for="m in r.fact?.snapshot" :key="m.label">{{ m.label }} {{ m.value }} · {{ m.observation }} · {{ m.source }}</p>
      <DisclosureEnd/>
      </details>
    </article>
  </template>
  <section v-if="selected.length===2" @keydown.esc="closePair" ref="sheet" class="pair" aria-label="Head to head">
    <div class="bar"><strong>Head to head</strong><button @click="closePair">Close details</button></div>
    <div class="duo"><strong v-for="r in selected" :key="r.symbol">{{ r.symbol }} · {{ r.stock.end_date }}</strong></div>
    <div class="duo" v-for="(checks,i) in metricRows" :key="i">
      <div v-for="(c,j) in checks" :key="j"><template v-if="c">
        <strong>{{ c.title }}</strong> · {{ c.headlineValue || c.statusLabel || 'Missing' }}
        <small>{{ c.period || selected[j].stock.end_date }} · {{ c.sourceUrl || c.source || selected[j].stock.source }}</small>
        <small>{{ c.calculation || c.plainMeaning }}</small>
      </template><template v-else>Not applicable</template></div>
    </div>
    <div v-if="!metricRows.length" class="duo"><div v-for="r in selected" :key="r.symbol">{{ r.available.history }} · {{ r.stock.source }}
      <p v-for="m in r.fact?.snapshot" :key="m.label">{{ m.label }} {{ m.value }} · {{ m.observation }} · {{ m.source }}</p></div></div>
    <SectionExit title="Head to head" label="Close head to head" @close="closePair"/>
  </section>
</div>
</template>
<style scoped>
.ranks{font-variant-numeric:tabular-nums}
.guide{color:var(--ink-soft);font-size:13px;margin:0 0 12px}
.leader,.name strong,.analysis{color:var(--accent-text)}
.leader,.name strong{font-size:16px}
.grid{font-weight:600}
.grid small{font-weight:400;margin-bottom:3px}
.score{color:var(--accent-text)}
.score-number{font-size:24px;line-height:1.15;letter-spacing:-.5px}.score-number span,.factor b span{font-size:12px;font-weight:500;color:var(--ink-soft)}
.group-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:12px}.group-heading h4{margin:0;font-size:13px}.lead{color:var(--accent-text);font-size:13px;font-weight:600}
.score-explanation{margin-top:12px;padding:12px;border-radius:10px;background:var(--canvas-lift);min-width:0}
.basis-title{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;font-size:14px}
.stage-title{font-size:12px;color:var(--ink-soft);margin-top:7px}
.factors{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,110px),1fr));gap:6px;margin-top:6px}
.factor{background:var(--surface,Canvas);padding:7px;border-radius:7px;min-width:0}.factor b{font-size:16px}.factor small{line-height:1.3}
.math{margin-top:8px}.math summary{font-weight:600;color:var(--accent-text)}.math p,.caveat{font-size:12px;color:var(--ink-soft);margin:7px 0}
.factor-table{overflow-x:auto}.factor-table table{width:100%;border-collapse:collapse;font-size:12px;text-align:left}.factor-table th,.factor-table td{padding:6px;border-bottom:1px solid var(--line);vertical-align:top}.factor-table th:not(:first-child),.factor-table td:not(:first-child){text-align:right;white-space:nowrap}
.meter{height:4px;background:var(--canvas-lift);border-radius:5px;max-width:80px;margin-top:4px}
.meter i{display:block;height:100%;background:var(--da-signal,var(--da-unknown));border-radius:inherit}
article.first{border-color:var(--da-info)}
article .bar{border-top:1px solid var(--line);margin:12px 0 4px;padding-top:8px;font-size:13px}
.action{background:var(--canvas-lift);padding:4px 9px;border-radius:6px}
article summary{font-size:13px;color:var(--ink-soft)}
article label{display:flex;align-items:center;gap:5px;min-height:34px}
article input{accent-color:var(--accent);width:16px;height:16px}
.analysis{font-weight:600;border-color:var(--line)}
.analysis:hover{background:var(--accent-soft)}
@media(max-width:550px){.action{order:-1;width:100%}.grid{font-size:13px}.bar{font-size:13px}.analysis{padding:7px}.name small{margin-top:3px}}

.ranks{min-width:0;line-height:1.45}
.bar,.grid,.duo{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.grid,.duo{display:grid;grid-template-columns:1.8fr repeat(6,1fr)}
.duo{grid-template-columns:1fr 1fr;padding:10px 0;border-bottom:1px solid #8884;align-items:start}
.name{position:sticky;left:0}
article,.pair{border:1px solid #8884;border-radius:14px;margin:8px 0;padding:14px}
small{display:block;color:var(--ink-soft);font-size:12px}
.bar{margin:8px 0}
summary,label,button,select{cursor:pointer}
button,select{background:transparent;color:inherit;border:1px solid #8886;border-radius:9px;padding:8px;font:inherit}
.pair{background:var(--surface,Canvas);color:var(--ink,CanvasText)}
@media(max-width:850px){.grid{grid-template-columns:repeat(3,minmax(0,1fr));align-items:start}.name{grid-column:1/-1}.pair{position:fixed;inset:auto 0 0;max-height:75dvh;overflow:auto;z-index:101;margin:0;background:var(--surface,Canvas);color:var(--ink,CanvasText)}.pair .bar{position:sticky;top:0;background:var(--surface,Canvas)}}
</style>
