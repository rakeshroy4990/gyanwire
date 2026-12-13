<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useStockInsight } from '../../../composables/useStockInsight.js';
import {
  consensusLabel,
  formatInsightInr,
  formatInsightPct,
  hasSectorGrowth,
  ratingSplit,
  sourceLine,
  upsidePct,
} from '../../../services/portfolio/spread/stockInsight.js';

const props = defineProps({
  symbol: { type: String, required: true },
  name: { type: String, default: '' },
  sector: { type: String, default: '' },
  reason: { type: String, default: '' },
});

const emit = defineEmits(['back']);

const headingRef = ref(null);
const { insight, loading, error, load } = useStockInsight();

onMounted(async () => {
  await load(props.symbol);
  await nextTick();
  headingRef.value?.focus?.();
});

watch(() => props.symbol, (symbol) => {
  load(symbol);
});

const data = computed(() => insight.value);
const displayName = computed(() => data.value?.name || props.name || props.symbol);
const displaySector = computed(() => data.value?.sector || props.sector || null);
const priceText = computed(() => formatInsightInr(data.value?.price?.value) || 'Not on file');
const showGrowth = computed(() => hasSectorGrowth(data.value?.sectorGrowth));
const priceAsOf = computed(() => data.value?.price?.asOf || null);

const growth = computed(() => data.value?.sectorGrowth || {});
const growthValueText = computed(() => {
  const pct = growth.value.valuePct;
  if (pct == null || !Number.isFinite(Number(pct))) return 'Not available';
  return formatInsightPct(pct);
});
const growthTone = computed(() => {
  const pct = Number(growth.value.valuePct);
  if (!Number.isFinite(pct)) return '';
  if (pct > 0) return 'is-up';
  if (pct < 0) return 'is-down';
  return '';
});
const growthCompare = computed(() => {
  const value = growth.value.valuePct;
  const bench = growth.value.benchmarkPct;
  const label = growth.value.benchmarkLabel || 'benchmark';
  if (value == null || bench == null || !Number.isFinite(Number(value)) || !Number.isFinite(Number(bench))) {
    return 'Not available';
  }
  if (Number(value) > Number(bench)) return `Growing faster than ${label}.`;
  if (Number(value) < Number(bench)) return `Growing slower than ${label}.`;
  return `Growing in line with ${label}.`;
});
const growthSource = computed(() => sourceLine(growth.value.source, growth.value.asOf));

const analyst = computed(() => data.value?.analyst || {});
const split = computed(() => ratingSplit({
  buy: analyst.value.buy,
  hold: analyst.value.hold,
  sell: analyst.value.sell,
}));
const consensus = computed(() => consensusLabel(split.value));
const upside = computed(() => upsidePct(data.value?.price?.value, analyst.value.targetMeanInr));
const upsideText = computed(() => {
  const pct = upside.value;
  if (pct == null) return 'Not available';
  const abs = formatInsightPct(pct);
  if (pct >= 0) return `${abs} upside`;
  return `${abs} downside`;
});
const analystSource = computed(() => sourceLine(analyst.value.source, analyst.value.asOf));
const showAnalystBar = computed(() => {
  const total = analyst.value.totalAnalysts;
  return total != null && Number(total) > 0 && split.value;
});
const degraded = computed(() => Boolean(data.value?.degraded));

function na(value) {
  if (value == null || value === '') return 'Not available';
  return value;
}

function retry() {
  load(props.symbol);
}
</script>

<template>
  <div class="sid" :class="{ 'sid--fade': true }">
    <button type="button" class="sid__back" @click="emit('back')">‹ Back to ideas</button>

    <div v-if="loading" class="sid__skeletons" aria-hidden="true">
      <div class="sid__skel sid__skel--lg" />
      <div class="sid__skel" />
      <div class="sid__skel sid__skel--card" />
      <div class="sid__skel sid__skel--card" />
    </div>

    <div v-else-if="error" class="sid__error">
      <p>{{ error }}</p>
      <button type="button" class="sid__retry" @click="retry">Retry</button>
    </div>

    <template v-else>
      <p v-if="degraded" class="sid__degraded">Some data is unavailable right now.</p>

      <div class="sid__identity">
        <div class="sid__identity-main">
          <h2 ref="headingRef" tabindex="-1">{{ displayName }}</h2>
          <p class="sid__meta">
            <span>{{ props.symbol }}</span>
            <span v-if="displaySector" class="sid__sector">{{ displaySector }}</span>
          </p>
        </div>
        <div class="sid__price">
          <p class="sid__source">Current price</p>
          <p class="sid__price-value">{{ priceText }}</p>
          <p v-if="priceAsOf" class="sid__source">as of {{ priceAsOf }}</p>
        </div>
      </div>

      <section class="sid__card">
        <h3>Why this idea</h3>
        <p class="sid__reason">{{ reason || 'Not available' }}</p>
      </section>

      <section v-if="showGrowth" class="sid__card">
        <h3>{{ displaySector || 'Sector' }}</h3>
        <div class="sid__row">
          <span class="sid__label">
            {{ na(growth.metricLabel) }}
            <template v-if="growth.periodLabel"> · {{ growth.periodLabel }}</template>
          </span>
          <strong class="sid__stat" :class="growthTone">{{ growthValueText }}</strong>
        </div>
        <p class="sid__bench">
          <template v-if="growth.benchmarkLabel != null && growth.benchmarkPct != null">
            {{ growth.benchmarkLabel }}: {{ formatInsightPct(growth.benchmarkPct) }}
          </template>
          <template v-else>Not available</template>
        </p>
        <p class="sid__compare">{{ growthCompare }}</p>
        <p v-if="growthSource" class="sid__source">{{ growthSource }}</p>
      </section>

      <section class="sid__card">
        <h3>Analyst view</h3>
        <template v-if="showAnalystBar">
          <div class="sid__bar" aria-hidden="true">
            <span class="is-buy" :style="{ width: `${split.buyPct}%` }" />
            <span class="is-hold" :style="{ width: `${split.holdPct}%` }" />
            <span class="is-sell" :style="{ width: `${split.sellPct}%` }" />
          </div>
          <div class="sid__counts">
            <span>Buy {{ analyst.buy }}</span>
            <span>Hold {{ analyst.hold }}</span>
            <span>Sell {{ analyst.sell }}</span>
          </div>
          <p class="sid__consensus">
            {{ analyst.totalAnalysts }} analysts · {{ consensus || 'Not available' }}
          </p>
          <div class="sid__row">
            <span class="sid__label">Average target</span>
            <span>
              {{ formatInsightInr(analyst.targetMeanInr) || 'Not available' }}
              <span class="sid__upside"> · {{ upsideText }}</span>
            </span>
          </div>
          <div
            v-if="analyst.targetLowInr != null && analyst.targetHighInr != null"
            class="sid__row"
          >
            <span class="sid__label">Target range</span>
            <span>
              {{ formatInsightInr(analyst.targetLowInr) }} – {{ formatInsightInr(analyst.targetHighInr) }}
            </span>
          </div>
          <p v-if="analystSource" class="sid__source">{{ analystSource }}</p>
        </template>
        <p v-else>No analyst ratings available</p>
        <p v-if="!showAnalystBar && analystSource" class="sid__source">{{ analystSource }}</p>
      </section>

      <div class="sid__actions">
        <button type="button" class="sid__btn sid__btn--secondary" @click="emit('back')">
          Back to ideas
        </button>
      </div>
      <p class="sid__disclaimer">Informational only. Not investment advice.</p>
    </template>
  </div>
</template>

<style scoped>
.sid {
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--hs-ink);
  font-family: 'DM Sans', sans-serif;
  min-height: 0;
  flex: 1;
  overflow-y: auto;
}

.sid__back {
  align-self: flex-start;
  min-height: 44px;
  padding: 8px 4px;
  border: none;
  background: transparent;
  color: var(--hs-green);
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
}

.sid__degraded {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--hs-amber-chip-bg);
  color: var(--hs-amber-chip-tx);
  font-size: 14px;
}

.sid__identity {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.sid__identity h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  outline: none;
}

.sid__meta {
  margin: 6px 0 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 14px;
  color: var(--hs-ink-3);
}

.sid__sector {
  background: var(--hs-amber-chip-bg);
  color: var(--hs-amber-chip-tx);
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 13px;
}

.sid__price-value {
  margin: 0;
  font-family: 'Fraunces', serif;
  font-size: 28px;
  font-weight: 600;
  text-align: right;
}

.sid__card {
  background: var(--hs-card);
  border: 1px solid var(--hs-border);
  border-radius: 16px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sid__card h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}

.sid__reason {
  margin: 0;
  font-size: 15px;
  line-height: 1.45;
  color: var(--hs-ink-2);
}

.sid__row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: baseline;
  flex-wrap: wrap;
  font-size: 15px;
}

.sid__label {
  font-size: 14px;
  color: var(--hs-ink-3);
}

.sid__stat {
  font-family: 'Fraunces', serif;
  font-size: 28px;
  font-weight: 600;
}

.sid__stat.is-up { color: var(--hs-green); }
.sid__stat.is-down { color: var(--hs-red-chip-tx); }

.sid__bench,
.sid__compare {
  margin: 0;
  font-size: 14px;
  color: var(--hs-ink-2);
}

.sid__source {
  margin: 0;
  font-size: 12px;
  color: var(--hs-ink-3);
}

.sid__bar {
  display: flex;
  height: 12px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--hs-track);
}

.sid__bar .is-buy { background: var(--hs-green); }
.sid__bar .is-hold { background: var(--hs-amber); }
.sid__bar .is-sell { background: var(--hs-red-chip-tx); }

.sid__counts {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 15px;
}

.sid__consensus {
  margin: 0;
  font-size: 14px;
  color: var(--hs-ink-2);
}

.sid__upside {
  color: var(--hs-ink-3);
  font-size: 14px;
}

.sid__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.sid__btn {
  min-height: 48px;
  padding: 12px 18px;
  border-radius: var(--hs-radius-btn);
  font-weight: 700;
  font-size: 16px;
  cursor: pointer;
  font-family: inherit;
}

.sid__btn--secondary {
  background: transparent;
  color: var(--hs-green);
  border: 1.5px solid var(--hs-green);
}

.sid__disclaimer {
  margin: 0;
  font-size: 13px;
  color: var(--hs-ink-3);
}

.sid__skeletons {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sid__skel {
  height: 18px;
  border-radius: 10px;
  background: var(--hs-track);
}

.sid__skel--lg { height: 28px; width: 70%; }
.sid__skel--card { height: 96px; }

.sid__error {
  border: 1px solid var(--hs-border);
  border-radius: 16px;
  padding: 16px;
}

.sid__error p {
  margin: 0 0 12px;
  color: var(--hs-ink-2);
}

.sid__retry {
  min-height: 44px;
  padding: 10px 16px;
  border-radius: var(--hs-radius-btn);
  border: 1.5px solid var(--hs-green);
  background: transparent;
  color: var(--hs-green);
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
}

@media (prefers-reduced-motion: no-preference) {
  .sid--fade {
    animation: sid-fade 150ms ease;
  }
}

@keyframes sid-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
</style>
