<script setup>
import { computed } from 'vue';
import { currentWebQuote } from '../../utils/deepAnalysisStockInput.js';

const props = defineProps({ stock: Object, years: Number });
defineEmits(['years']);

const finite = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
const price = value => finite(value)
  ? Number(value).toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : '—';
const number = value => finite(value) ? Number(value).toLocaleString('en-IN') : '—';
const dateLabel = value => {
  const iso = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const date = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
};
const bars = computed(() => (props.stock?.ohlcv || [])
  .filter(b => finite(b.rawClose) && Number(b.rawClose) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)))
  .slice().sort((a, b) => a.date.localeCompare(b.date)));
const latest = computed(() => bars.value.at(-1));
const first = computed(() => bars.value[0]);
const quote = computed(() => currentWebQuote(props.stock));
const sameSession = computed(() => quote.value && latest.value?.date === quote.value.session);
const tradedTime = computed(() => quote.value
  ? new Date(quote.value.tradedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })
  : '');
const points = computed(() => {
  if (bars.value.length < 2) return '';
  const prices = bars.value.map(b => Number(b.rawClose));
  const low = Math.min(...prices);
  const range = Math.max(...prices) - low;
  const start = Date.parse(first.value.date);
  const span = Date.parse(latest.value.date) - start || 1;
  return bars.value.map(b => [
    (Date.parse(b.date) - start) * 800 / span,
    range ? 115 - 110 * (Number(b.rawClose) - low) / range : 60,
  ].join(',')).join(' ');
});
const canPlot = computed(() => bars.value.length > 1 && !!points.value);
const incomplete = computed(() => !props.stock?.coverage || props.stock.coverage.basis !== 'TOTAL_RETURN'
  || Number(props.stock.coverage.missingArchives) > 0 || bars.value.length < 2);
const metrics = [
  ['Revenue growth', 'revenue_yoy_pct', '%'],
  ['Return on equity', 'roe_pct', '%'],
  ['Operating margin', 'opm_pct', '%'],
  ['Debt / equity', 'debt_to_equity', ''],
  ['Return on assets', 'roa_pct', '%'],
  ['Net interest margin', 'nim', '%'],
  ['Gross NPA', 'gnpa_pct', '%'],
  ['Net NPA', 'nnpa_pct', '%'],
];
const facts = computed(() => {
  const fundamentals = props.stock?.fundamentals || {};
  return metrics.flatMap(([label, key, suffix]) => {
    const evidence = fundamentals.metricEvidence?.[key];
    if (!finite(fundamentals[key]) || !evidence?.period || !evidence?.publishedAt || !evidence?.source) return [];
    const period = String(evidence.period).slice(0, 10);
    const publication = String(evidence.publishedAt).slice(0, 10);
    const asOf = String(props.stock?.marketSession?.asOf || new Date().toISOString()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(period) || !/^\d{4}-\d{2}-\d{2}$/.test(publication)
        || period > publication || publication > asOf) return [];
    return [{ label, value: number(fundamentals[key]) + suffix, period, publication, source: evidence.source }];
  });
});
</script>

<template>
  <section v-if="stock?.coverage && stock.found" class="history" aria-label="Exchange price history">
    <header class="history__header">
      <div>
        <h4>{{ stock.companyName || stock.symbol }}</h4>
        <span class="history__muted">{{ stock.exchange }} · {{ stock.symbol }}<template v-if="['SUSPENDED', 'DELISTED'].includes(stock.status)"> · {{ stock.status.toLowerCase() }}</template></span>
      </div>
      <div class="history__quote">
        <template v-if="quote">
          <strong>{{ price(quote.price) }}</strong>
          <span>Latest price · {{ dateLabel(quote.session) }} · {{ tradedTime }} IST</span>
          <span>{{ quote.source }}</span>
        </template>
        <template v-else>
          <strong>Unavailable</strong>
          <span>Current web price</span>
        </template>
      </div>
    </header>
    <p v-if="sameSession" class="history__muted">Exchange session · {{ dateLabel(latest.date) }}</p>
    <dl v-if="sameSession" class="history__metrics">
      <div><dt>Open</dt><dd>{{ price(latest.open) }}</dd></div>
      <div><dt>Day high</dt><dd>{{ price(latest.high) }}</dd></div>
      <div><dt>Day low</dt><dd>{{ price(latest.low) }}</dd></div>
      <div><dt>Volume</dt><dd>{{ number(latest.volume) }}</dd></div>
    </dl>
    <div v-if="canPlot" class="history__chart">
      <label>Price history
        <select :value="years" @change="$emit('years', Number($event.target.value))">
          <option v-for="n in [1,3,5,10,15,20,50]" :key="n" :value="n">{{ n === 50 ? 'All available' : n === 1 ? '1 year' : n + ' years' }}</option>
        </select>
      </label>
      <svg viewBox="0 0 800 120" role="img" aria-label="Historical closing prices, not dividend or split adjusted">
        <polyline v-if="!incomplete" :points="points" fill="none" stroke="currentColor" stroke-width="2" />
        <circle v-else v-for="(point, index) in points.split(' ')" :key="index" :cx="point.split(',')[0]" :cy="point.split(',')[1]" r="2" fill="currentColor" />
      </svg>
      <div class="history__dates"><span>{{ dateLabel(first.date) }}</span><span>{{ dateLabel(latest.date) }}</span></div>
    </div>
    <p v-if="canPlot || sameSession" class="history__muted">Historical data: {{ stock.exchange }} end-of-day market data.</p>
    <div v-if="facts.length" class="history__fundamentals">
      <h4>Reported company fundamentals</h4>
      <dl class="history__metrics">
        <div v-for="fact in facts" :key="fact.label">
          <dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd>
          <small>{{ dateLabel(fact.period) }} · {{ fact.source }}<br>Published {{ dateLabel(fact.publication) }}</small>
        </div>
      </dl>
    </div>
  </section>
</template>

<style scoped>
.history { margin: 1rem 0 0; border: 1px solid #8291a54d; border-radius: .8rem; padding: 1rem; font-size: .88rem; }
.history__header { display:flex; justify-content:space-between; gap:1rem; flex-wrap:wrap; align-items:flex-start; }
.history h4 { margin:0 0 .3rem; font-size:1rem; }
.history__muted, dt, small, .history__quote span, .history__dates { opacity:.72; font-size:.8rem; }
.history__quote { display:grid; gap:.25rem; text-align:right; }
.history__quote strong { font-size:1.6rem; font-variant-numeric:tabular-nums; }
.history__metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(110px,1fr)); gap:.8rem; margin:1rem 0; }
.history__metrics div { border-top:1px solid #8291a54d; padding-top:.6rem; }
dd { margin:.25rem 0; font-size:1rem; font-weight:600; font-variant-numeric:tabular-nums; }
.history__chart { margin-top:1rem; }
.history__chart label { display:flex; gap:.5rem; justify-content:space-between; align-items:center; }
select { cursor:pointer; padding:.35rem; }
svg { width:100%; max-height:13rem; color:#199c87; overflow:visible; }
.history__dates { display:flex; justify-content:space-between; }
.history__fundamentals { border-top:1px solid #8291a54d; margin-top:1rem; padding-top:1rem; }
</style>
