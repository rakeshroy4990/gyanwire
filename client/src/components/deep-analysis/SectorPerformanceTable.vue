<script setup>
import AnalysisStatus from './AnalysisStatus.vue';
import {sectorStatus,observation,observedDirection,volatilityStatus,observedInfo} from '../../utils/deepAnalysisWorkspaceStatus.js';
import { nextTick, ref } from 'vue';
import SectionExit from './SectionExit.vue';
import { sectorAverageText } from '../../utils/deepAnalysisTax.js';

defineProps({
  sectorAgg: { type: Object, default: null },
});

const emit = defineEmits(['select-stock']);
const selectedSectorKey = ref(null);

function bucketKey(bucket) {
  return `${bucket?.sector || ''}|${bucket?.cap_tier || ''}`;
}

function toggleSector(bucket) {
  const key = bucketKey(bucket);
  selectedSectorKey.value = selectedSectorKey.value === key ? null : key;
}

async function closeSector(event) {
  const row = event.currentTarget.closest('tr')?.previousElementSibling;
  selectedSectorKey.value = null;
  await nextTick();
  row?.focus({preventScroll:true});
  row?.scrollIntoView({block:'start'});
}

function formatCapTier(raw) {
  const upper = String(raw || '').toUpperCase();
  if (upper === 'LARGE' || upper === 'LARGECAP') return 'Large company';
  if (upper === 'MID' || upper === 'MIDCAP') return 'Mid-size company';
  if (upper === 'SMALL' || upper === 'SMALLCAP') return 'Small company';
  return raw || 'All sizes';
}
</script>

<template>
  <section v-if="sectorAgg && sectorAgg.buckets?.length" class="card" aria-label="How Indian sectors are performing">
    <div class="section-head">
      <h4>How Different Indian Sectors Are Performing</h4>
      <p>Compare returns, price bumps, and daily trading activity across sectors. An average is shown only when at least 3 stocks were checked. Click any sector to see its best-performing stocks.</p>
    </div>
    <div class="table-wrap">
      <table class="plain-table">
        <thead>
          <tr>
            <th>Sector</th>
            <th>Company Size</th>
            <th>Stocks Checked</th>
            <th>Average Total Return</th>
            <th>Typical Yearly Swing</th>
            <th>Daily Trading Volume (₹ Cr)</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="(bucket, idx) in sectorAgg.buckets" :key="bucketKey(bucket) || idx">
            <tr
              class="sector-row"
              :class="{ 'sector-row--open': selectedSectorKey === bucketKey(bucket) }"
              role="button"
              tabindex="0"
              :aria-expanded="selectedSectorKey === bucketKey(bucket)"
              @click="toggleSector(bucket)"
              @keydown.enter.prevent="toggleSector(bucket)"
              @keydown.space.prevent="toggleSector(bucket)"
            >
              <td data-label="Sector">
                <span class="sector-row__chevron" aria-hidden="true">{{ selectedSectorKey === bucketKey(bucket) ? '▾' : '▸' }}</span>
                <strong>{{ bucket.sector }}</strong>
              </td>
              <td data-label="Company Size">{{ formatCapTier(bucket.cap_tier) }}</td>
              <td data-label="Stocks Checked">{{ bucket.stock_count }}</td>
              <td data-label="Average Total Return"><AnalysisStatus :status="sectorStatus(bucket)" :label="sectorStatus(bucket)==='unknown'?'Not available':sectorAverageText(bucket)"/></td>
              <td data-label="Typical Yearly Swing"><AnalysisStatus :status="sectorStatus(bucket,'avg_ann_vol_pct')" :label="sectorStatus(bucket,'avg_ann_vol_pct')==='unknown'?'Not available':sectorAverageText(bucket,'avg_ann_vol_pct')"/></td>
              <td data-label="Daily Trading Volume (₹ Cr)"><AnalysisStatus :status="observedInfo(bucket.total_adv20_cr,{min:0})" :label="observation(bucket.total_adv20_cr)==null?'Unavailable':'₹'+Number(bucket.total_adv20_cr).toLocaleString('en-IN',{maximumFractionDigits:1})+' Cr'"/></td>
            </tr>
            <tr v-if="selectedSectorKey === bucketKey(bucket)" class="sector-detail-row">
              <td colspan="6">
                <div class="sector-stocks">
                  <div class="sector-stocks__head">
                    <strong>Best stocks in {{ bucket.sector }} · {{ formatCapTier(bucket.cap_tier) }}</strong>
                    <span>Ranked by historical total return. Tap Open Plan for exact buy/sell steps.</span>
                  </div>
                  <div v-if="bucket.top_stocks && bucket.top_stocks.length" class="sector-stocks__grid">
                    <div v-for="(stock, sIdx) in bucket.top_stocks" :key="stock.symbol" class="sector-stock-card">
                      <div class="sector-stock-card__top">
                        <span class="sector-stock-card__rank">#{{ sIdx + 1 }}</span>
                        <strong class="sector-stock-card__sym">{{ stock.symbol }}</strong>
                        <AnalysisStatus :status="observedDirection(stock.total_return_pct)" :label="observation(stock.total_return_pct)==null?'Unavailable':(Number(stock.total_return_pct)>=0?'+':'')+Number(stock.total_return_pct).toFixed(1)+'%'"/>
                      </div>
                      <div class="sector-stock-card__meta">
                        <span>Yearly swing: <AnalysisStatus :status="volatilityStatus(observation(stock.ann_vol_pct))" :label="observation(stock.ann_vol_pct)==null?'Unavailable':'±'+Number(stock.ann_vol_pct).toFixed(1)+'%'"/></span>
                        <span>Daily vol: <AnalysisStatus :status="observedInfo(stock.adv20_cr,{min:0})" :label="observation(stock.adv20_cr)==null?'Unavailable':'₹'+Number(stock.adv20_cr).toLocaleString('en-IN',{maximumFractionDigits:1})+' Cr'"/></span>
                      </div>
                      <button
                        type="button"
                        class="btn btn--ghost sector-stock-card__btn"
                        @click.stop="emit('select-stock', stock.symbol)"
                      >
                        Open Plan
                      </button>
                    </div>
                  </div>
                  <p v-else class="sector-stocks__empty">No individual stock breakdown available for this sector yet.</p>
                  <SectionExit :title="bucket.sector" label="Collapse sector" :sticky="false" @close="closeSector"/>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </section>
  <p v-else class="deep-disclosure">Sector performance is not available yet.</p>
</template>

<style scoped>
.card {
  padding: 1rem 1.1rem;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}
.section-head h4 { margin: 0 0 0.35rem; }
.section-head p { margin: 0 0 0.8rem; color: var(--ink-soft); }
.table-wrap { overflow-x: auto; }
.plain-table { width: 100%; border-collapse: collapse; }
.plain-table th, .plain-table td { padding: 0.55rem 0.65rem; border-bottom: 1px solid var(--edge); text-align: left; }
.plain-table th { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.03em; color: var(--ink-soft); }
.txt-good { color: var(--good); font-weight: 600; }
.txt-caution { color: var(--danger); font-weight: 600; }
.sector-row { cursor: pointer; }
.sector-row:hover, .sector-row:focus-visible, .sector-row--open { background: var(--canvas-lift); outline: none; }
.sector-row__chevron { display: inline-block; width: 1rem; color: var(--ink-soft); font-size: 0.82rem; }
.sector-detail-row td { white-space: normal; padding: 0.85rem 0.9rem; background: var(--canvas-lift); }
.sector-stocks { display: flex; flex-direction: column; gap: 0.7rem; }
.sector-stocks__head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.45rem; }
.sector-stocks__head span, .sector-stock-card__meta, .sector-stocks__empty { font-size: 0.8rem; color: var(--ink-soft); }
.sector-stocks__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(215px,100%), 1fr)); gap: 0.65rem; }
.sector-stock-card { padding: 0.7rem 0.8rem; border-radius: 9px; border: 1px solid var(--line); background: var(--surface); display: flex; flex-direction: column; gap: 0.45rem; }
.sector-stock-card__top { display: flex; align-items: center; gap: 0.45rem; }
.sector-stock-card__rank { font-size: 0.72rem; font-weight: 700; padding: 0.12rem 0.42rem; border-radius: 999px; background: var(--accent-soft); color: var(--accent-text); }
.sector-stock-card__ret { margin-left: auto; font-size: 0.86rem; }
.sector-stock-card__btn { align-self: flex-start; padding: 0.3rem 0.65rem; font-size: 0.8rem; }
.deep-disclosure { color: var(--ink-soft); }
@media(max-width:680px){
.card{padding:10px;min-width:0}.table-wrap{overflow:visible}.plain-table{display:block;width:100%;font-size:13px}.plain-table thead{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}.plain-table tbody{display:grid;gap:8px}.sector-row{display:grid;border:1px solid var(--line);border-radius:10px;padding:8px;min-width:0}.sector-row td{display:flex;justify-content:space-between;align-items:center;gap:8px;border:0;padding:5px 0;text-align:right;overflow-wrap:anywhere}.sector-row td[data-label]::before{content:attr(data-label);text-align:left;color:var(--ink-soft);font-size:12px;font-weight:600}.sector-row td:first-child{justify-content:flex-start;font-size:14px;border-bottom:1px solid var(--line);padding-bottom:8px}.sector-row td:first-child::before{display:none}.sector-detail-row,.sector-detail-row td{display:block;width:100%;min-width:0}.sector-detail-row td{padding:8px;border-radius:10px}.sector-stock-card__top{flex-wrap:wrap}
}
</style>
