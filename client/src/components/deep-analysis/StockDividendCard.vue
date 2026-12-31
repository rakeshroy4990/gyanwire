<script setup>
import AnalysisStatus from './AnalysisStatus.vue';
import { computed } from 'vue';
import { dividendYieldRating, trailingDividendYield } from '../../utils/deepAnalysisSectionRatings.js';
import { formatInrPlain, formatPricePlain } from '../../utils/deepAnalysisPlan.js';
import { displayPrivateValue } from '../../utils/rupeePrivacy.js';

const props = defineProps({
  quote: { type: Object, required: true },
  sectionRating: { type: Object, default: null },
  plan: { type: Object, required: true },
  valuesHidden: { type: Boolean, default: false },
});

const dividendPerShare = computed(() => {
  const raw = props.quote.data?.dividendPerShare;
  if (raw == null || (typeof raw === 'string' && raw.trim() === '')) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
});
const price = computed(() => {
  const snapshot = props.plan.stockInput?.snapshot;
  if (snapshot) return snapshot.executionPrice.status === 'ok' ? snapshot.executionPrice.value : null;
  return props.plan.isSampleData ? null : props.plan.position?.currentPrice;
});
const verifiedTrailing=computed(()=>props.quote.status==='ready'&&props.quote.data?.dividendBasis==='TRAILING_365_DAY_EVENTS'&&props.quote.data?.windowStart&&props.quote.data?.windowEnd);
const fromSavedQuote = computed(() => props.quote.data?.fromCache === true);
const yieldPct = computed(() => {
  if (dividendPerShare.value == null || !(price.value > 0) || fromSavedQuote.value) return null;
  return (dividendPerShare.value / price.value) * 100;
});
const yieldRating = computed(() => {
  const rating = dividendYieldRating(trailingDividendYield(props.quote,price.value));
  return props.plan.isSampleData ? null : (props.sectionRating || rating);
});
const costYield = computed(() => {
  const avg = props.plan.position?.avgBuyPrice;
  if (!props.plan.position?.owned || !(avg > 0) || dividendPerShare.value == null) return null;
  return displayPrivateValue(dividendPerShare.value / avg * 100, props.valuesHidden, v => `${v.toFixed(2)}%`, '••••%');
});
const holdingDividend = computed(() => {
  const shares = props.plan.position?.shares;
  if (!props.plan.position?.owned || !(shares > 0) || dividendPerShare.value == null) return null;
  return displayPrivateValue(shares * dividendPerShare.value, props.valuesHidden, formatInrPlain, '₹••••');
});
</script>

<template>
  <article class="check-card dividend-card" aria-label="Dividend">
    <h6>Dividend</h6>
    <p v-if="quote.status === 'loading'" role="status">Loading dividend data…</p>
    <p v-else-if="quote.status === 'error'" role="status">Dividend data could not be loaded.</p>
    <p v-else-if="dividendPerShare == null" role="status">The provider did not report a dividend per share for the last 12 months.</p>
    <template v-else>
      <dl>
        <div>
          <dt>{{ verifiedTrailing ? 'Dividend per share, last 12 months' : 'Reported dividend per share' }}</dt>
          <dd><AnalysisStatus :status="verifiedTrailing?'info':'unknown'" :label="formatPricePlain(dividendPerShare)"/></dd>
        </div>
        <div v-if="holdingDividend != null">
          <dt>{{ verifiedTrailing?'Estimated annual gross income at your current share count':'Indicative income at current share count · payout basis unverified' }}</dt>
          <dd><AnalysisStatus :status="valuesHidden?'unknown':verifiedTrailing&&dividendPerShare>0?'positive':'info'" :label="holdingDividend"/></dd>
        </div>
        <div>
          <dt>Yield at current share price</dt>
          <dd><AnalysisStatus :status="yieldPct==null?'unknown':'info'" :label="yieldPct==null?'Unavailable':yieldPct.toFixed(2)+'%'"/></dd>
        </div>
        <div v-if="costYield != null">
          <dt>Dividend yield on your purchase cost</dt>
          <dd>{{ costYield }}</dd>
        </div>
        <div>
          <dt>Dividend yield rating</dt>
          <dd><AnalysisStatus :status="yieldRating?'info':'unknown'" :label="yieldRating?.label??'Payout evidence needed'" :provisional="yieldRating?.provisional"/></dd>
        </div>
      </dl>
      <p v-if="yieldRating">{{ yieldRating.method }}</p>
      <p v-if="verifiedTrailing">{{ quote.data.windowStart }} to {{ quote.data.windowEnd }} · trailing payout events.</p>
      <p v-else><AnalysisStatus status="unknown" label="Payout basis unverified"/> Provider observation only.</p>
      <p><AnalysisStatus status="unknown" label="Payout change unavailable"/> Prior comparable payout window is required to establish a reduction or suspension.</p>
      <p v-if="fromSavedQuote">Last saved dividend data. A fresh dividend quote is needed to score the yield.</p>
      <p v-else-if="yieldPct == null">A current share price is needed to calculate yield.</p>
      <p v-else>
        Yield uses {{ formatPricePlain(price) }} per share<template v-if="plan.stockInput?.snapshot?.executionPrice.session"> on {{ plan.stockInput.snapshot.executionPrice.session }}</template>.
        The rating measures trailing yield using Yahoo Finance dividend data. Future payouts can change; this is not your actual dividend receipt history.
      </p>
    </template>
    <template v-if="dividendPerShare == null && yieldRating">
      <AnalysisStatus :status="yieldRating.status" :label="yieldRating.label" :provisional="yieldRating.provisional"/>
      <p>{{ yieldRating.method }}</p>
    </template>
  </article>
</template>

<style scoped>
h6, p, dl, dd {
  margin: 0;
}

h6 {
  font-size: 1rem;
}

dl {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: 0.75rem;
}

dt, p {
  color: var(--ink-soft);
  font-size: 0.85rem;
}

dd {
  margin-top: 0.25rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
</style>
