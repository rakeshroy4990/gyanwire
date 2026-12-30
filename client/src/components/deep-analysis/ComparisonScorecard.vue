<script setup>
import { computed } from 'vue';
import AnalysisStatus from './AnalysisStatus.vue';
import { comparisonScorecard } from '../../utils/comparisonScorecard.js';

const props=defineProps({rows:{type:Array,default:()=>[]},complete:Boolean,hiddenValues:Boolean,conflict:Boolean,dividendQuotes:Map,matrix:Array});
const matrix=computed(()=>props.matrix||comparisonScorecard(props.rows,{complete:props.complete,hidden:props.hiddenValues,conflict:props.conflict,dividendQuotes:props.dividendQuotes}));
const minWidth=computed(()=>Math.max(0,156+props.rows.length*152)+'px');
</script>
<template>
  <section v-if="rows.length" class="scorecard" aria-label="Side-by-side stock scorecard">
    <div class="scorecard-heading">
      <h3>Compare at a glance</h3>
      <span>{{ rows.length }} {{ rows.length===1?'stock':'stocks' }} · Scores out of 100</span>
    </div>
    <div class="legend" aria-label="Score status legend">
      <AnalysisStatus status="positive" label="Strong"/>
      <AnalysisStatus status="mixed" label="Mixed"/>
      <AnalysisStatus status="weak" label="Weak"/>
      <AnalysisStatus status="critical" label="Critical risk"/>
      <AnalysisStatus status="info" label="Information"/>
      <AnalysisStatus status="forecast" label="Projection"/>
      <AnalysisStatus status="unknown" label="Unavailable"/>
    </div>
    <div class="matrix-scroll" tabindex="0" role="region" aria-label="Scrollable stock comparison table">
      <table :style="{minWidth}">
        <thead><tr><th scope="col" class="parameter">Parameter</th>
          <th v-for="r in rows" :key="r.stock.listingId||r.symbol" scope="col">{{ r.symbol }}<small>{{ r.stock.exchange }}</small></th>
        </tr></thead>
        <tbody>
          <tr v-for="metric in matrix" :key="metric.id" :data-metric="metric.id" :class="{emphasis:['overall','rank'].includes(metric.id)}">
            <th scope="row">{{ metric.label }}</th>
            <td v-for="(item,index) in metric.cells" :key="rows[index].stock.listingId||rows[index].symbol">
              <AnalysisStatus :status="item.status" :label="item.label" :provisional="item.provisional"/>
              <small v-if="item.detail">{{ item.detail }}</small>
              <small v-if="item.best" class="best-marker">Highest comparable score</small>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="note">Business growth is converted from /10 to /100. Provisional screens are separate from verified ratings. Approaching limit = 80% of the configured profile cap. Highest comparable score requires the same verified metric panel; it is not a purchase recommendation. Dividend income is a gross illustration, not a guaranteed payout.</p>
  </section>
</template>
<style scoped>
.scorecard{min-width:0;margin:16px 0;color:var(--ink)}
.scorecard-heading{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.scorecard-heading h3{font-size:17px;margin:0}.scorecard-heading span,.note{font-size:12px;color:var(--ink-soft)}
.legend{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px;font-size:11px}
.matrix-scroll{overflow:auto;max-width:100%;max-height:min(74dvh,760px);border:1px solid var(--line);border-radius:12px;overscroll-behavior-x:contain}
.matrix-scroll:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;text-align:left;font-size:13px;font-variant-numeric:tabular-nums}
th,td{padding:10px 12px;vertical-align:top;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
thead th{background:var(--canvas-lift);font-size:14px;position:sticky;top:0;z-index:1}
th:first-child{width:156px;position:sticky;left:0;z-index:2;background:var(--surface,Canvas);box-shadow:1px 0 var(--line)}
thead th:first-child{z-index:3;background:var(--canvas-lift)}
tbody th{font-size:13px;font-weight:600}
tbody td{background:var(--surface,Canvas)}
tr.emphasis td,tr.emphasis th{background:var(--canvas-lift);font-weight:700}
tr:last-child td,tr:last-child th{border-bottom:0}
small{display:block;color:var(--ink-soft);margin-top:4px;font-size:11px;line-height:1.4;font-weight:400}
.note{margin:8px 0}.best-marker{font-weight:650;color:var(--da-info)}
@media(max-width:550px){th:first-child{width:120px}th,td{padding:8px 8px}table{font-size:12px}.scorecard-heading h3{font-size:15px}}
</style>
