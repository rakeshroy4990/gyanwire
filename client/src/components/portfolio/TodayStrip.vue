<script setup>
import { computed, ref } from 'vue';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { usePortfolioReference } from '../../composables/usePortfolioReference.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { downloadExDividendCalendar } from '../../services/portfolio/exDividendCalendar.js';
import { bookDividendCoverage, bookDividendTotal, savedDividendEstimate } from '../../services/portfolio/reference.js';
import { rupeeWhole } from '../../services/portfolio/metrics.js';
import { pickOverviewStep } from '../../services/portfolio/overviewStep.js';
import { buildNextStepCards } from '../../services/portfolio/summaryCopy.js';
import DividendDrawer from './summary/DividendDrawer.vue';
import SpreadDrawer from './summary/SpreadDrawer.vue';
import YieldGapDrawer from './summary/YieldGapDrawer.vue';

const props = defineProps({
  view: { type: Object, required: true },
  model: { type: Object, required: true },
  holdings: { type: Array, default: () => [] },
});

const { profile } = useShareMarket();
const { reference } = usePortfolioReference();
const { hidden, rupees } = useRupeePrivacy();
const { book } = useTickertapeBook();
const spreadOpen = ref(false);
const yieldOpen = ref(false);
const dividendOpen = ref(false);

const step = computed(() => pickOverviewStep({
  events: props.view?.extras?.events || [],
  cards: buildNextStepCards(props.model).cards,
}));

const dayText = computed(() => {
  const day = props.view?.stats?.dayChange;
  if (day == null) return book.value === 'funds' ? '' : 'No day move on file';
  return rupees(rupeeWhole(day));
});

const investedText = computed(() => {
  const invested = props.view?.stats?.invested;
  if (invested == null || !Number.isFinite(Number(invested))) return 'Invested not on file';
  return rupees(rupeeWhole(invested));
});

const liveDividend = computed(() => props.view?.extras?.dividendEstimate || null);

/** Same book for strip total and drawer so both show the last calculation together. */
const bookHoldings = computed(() => {
  const fromProps = props.holdings || [];
  if (fromProps.some((row) => row?.symbol || row?.tradingsymbol)) return fromProps;
  return (props.view?.rows || []).map((row) => ({
    symbol: row.symbol,
    quantity: row.quantity,
  }));
});

const savedTotal = computed(() => bookDividendTotal(reference.value, bookHoldings.value));

const coverage = computed(() => bookDividendCoverage(reference.value, bookHoldings.value));

const dividendIssues = computed(() => {
  if (showingSaved.value) {
    return [
      ...coverage.value.missing.map((row) => ({ ...row, dividendStatus: 'unavailable' })),
      ...coverage.value.noPayout.map((row) => ({ ...row, dividendStatus: 'no-payout' })),
    ];
  }
  const live = liveDividend.value || {};
  return [
    ...(live.missing || []).map((row) => ({ ...row, dividendStatus: 'unavailable' })),
    ...(live.payers || []).filter((row) => Number(row.yearly) === 0)
      .map((row) => ({ ...row, dividendStatus: 'no-payout' })),
  ];
});

const showingSaved = computed(() => savedTotal.value != null);

const dividend = computed(() => {
  const saved = savedDividendEstimate(reference.value, bookHoldings.value);
  if (saved) return saved;
  // Last calc is on the strip (including ₹0) — do not hand the drawer a live, incomplete estimate.
  if (showingSaved.value) return null;
  return liveDividend.value;
});

const dividendText = computed(() => {
  if (book.value === 'funds') return '';
  if (showingSaved.value) return rupees(rupeeWhole(savedTotal.value));
  const live = Number(liveDividend.value?.yearly);
  if (Number.isFinite(live) && live > 0) return rupees(rupeeWhole(live));
  return 'Dividend data unavailable';
});

const dividendNote = computed(() => {
  const count = dividendIssues.value.length;
  if (!count) return '';
  const noun = count === 1 ? 'holding' : 'holdings';
  return `No payout or dividend data for ${count} ${noun}.`;
});

const missingYield = computed(() => dividendIssues.value);

const events = computed(() => props.view?.extras?.events || []);

const facts = computed(() => [
  dayText.value ? { key: 'day', label: 'Today', value: dayText.value } : null,
  investedText.value ? { key: 'invested', label: 'Total invested', value: investedText.value } : null,
  dividendText.value ? { key: 'dividend', label: 'Estimated dividends / year', value: dividendText.value, note: dividendNote.value } : null,
].filter(Boolean));

function openDividend() {
  const saved = savedTotal.value;
  if (saved != null && saved > 0) {
    dividendOpen.value = true;
    return;
  }
  if (dividendIssues.value.length) {
    yieldOpen.value = true;
    return;
  }
  if (showingSaved.value) return;
  const shown = Number(dividend.value?.yearly);
  if (Number.isFinite(shown) && shown > 0) dividendOpen.value = true;
  else if (missingYield.value.length) yieldOpen.value = true;
}

function onStep() {
  if (step.value?.kind === 'calendar' && step.value.event) {
    downloadExDividendCalendar(step.value.event);
    return;
  }
  if (step.value?.kind === 'spread') spreadOpen.value = true;
}
</script>

<template>
  <section class="today-strip" aria-label="What to notice today">
    <ul v-if="facts.length" class="today-strip__facts">
      <li v-for="fact in facts" :key="fact.key">
        <p>{{ fact.label }}</p>
        <button
          v-if="fact.key === 'dividend'"
          type="button"
          class="today-strip__value"
          :aria-label="hidden ? 'Dividends / year, values hidden' : `Dividends / year, ${fact.value}`"
          @click="openDividend"
        >
          {{ fact.value }}
        </button>
        <strong v-else>{{ fact.value }}</strong>
        <button
          v-if="fact.note"
          type="button"
          class="today-strip__note"
          :aria-expanded="yieldOpen"
          @click="yieldOpen = true"
        >
          {{ fact.note }}
        </button>
      </li>
    </ul>

    <div v-if="events.length" class="today-strip__week">
      <h3>This week</h3>
      <ul>
        <li v-for="event in events" :key="`${event.symbol}-${event.date}-${event.kind}`">
          {{ event.symbol }} · {{ event.label }} · {{ event.date }}
        </li>
      </ul>
    </div>

    <div v-if="step" class="today-strip__step">
      <p>{{ step.body }}</p>
      <button
        v-if="step.kind === 'calendar' || step.kind === 'spread'"
        type="button"
        class="btn btn--primary"
        @click="onStep"
      >
        {{ step.title }}
      </button>
      <p v-else class="today-strip__title">{{ step.title }}</p>
    </div>

    <SpreadDrawer
      :open="spreadOpen"
      :model="model"
      :stock-route-name="profile.routes.analyst"
      @close="spreadOpen = false"
    />
    <YieldGapDrawer
      :open="yieldOpen"
      :rows="missingYield"
      :last-dividends="reference?.lastDividends || {}"
      @close="yieldOpen = false"
    />
    <DividendDrawer
      :open="dividendOpen"
      :estimate="dividend"
      :invested="view?.stats?.invested"
      @close="dividendOpen = false"
    />
  </section>
</template>

<style scoped>
.today-strip {
  display: grid;
  gap: 1rem;
  min-width: 0;
  width: 100%;
}

.today-strip__facts {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
  gap: 0.75rem;
}

.today-strip__facts li {
  display: grid;
  gap: 0.2rem;
  min-width: 0;
  padding: 0.85rem 1rem;
  border: 1px solid var(--line);
  border-radius: 12px;
}

.today-strip__facts p,
.today-strip__facts span,
.today-strip__week h3 {
  margin: 0;
  color: var(--ink-soft);
  font-size: 0.85rem;
}

.today-strip__note {
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: 0.85rem;
  text-align: left;
  text-decoration: underline;
  cursor: pointer;
  min-height: 2.75rem;
}

.today-strip__value {
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 700;
  text-align: left;
  text-decoration: underline;
  cursor: pointer;
  min-height: 2.75rem;
}

.today-strip__facts strong,
.today-strip__value,
.today-strip__title {
  color: var(--ink);
  font-size: 1.25rem;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.today-strip__week ul,
.today-strip__step p {
  margin: 0.25rem 0 0;
}

.today-strip__title {
  margin: 0;
  font-weight: 600;
}
</style>
