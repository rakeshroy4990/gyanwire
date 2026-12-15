<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useRupeePrivacy } from '../../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../../composables/useTickertapeBook.js';
import { dividendLifestyleCover } from '../../../services/portfolio/dividendLifestyle.js';
import { percentText, rupeeWhole } from '../../../services/portfolio/metrics.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  estimate: { type: Object, default: null },
  invested: { type: [Number, String], default: null },
});

const emit = defineEmits(['close']);

const closeBtn = ref(null);
const { rupees } = useRupeePrivacy();
const { profile } = useShareMarket();
const { location } = useTickertapeBook();

const yearly = computed(() => {
  const value = Number(props.estimate?.yearly);
  return Number.isFinite(value) && value > 0 ? value : null;
});

const monthly = computed(() => {
  if (yearly.value == null) return null;
  const fromEstimate = Number(props.estimate?.monthly);
  if (Number.isFinite(fromEstimate) && fromEstimate > 0) return fromEstimate;
  return yearly.value / 12;
});

const investedAmount = computed(() => {
  const fromProp = Number(props.invested);
  if (Number.isFinite(fromProp) && fromProp > 0) return fromProp;
  const fromEstimate = Number(props.estimate?.invested);
  return Number.isFinite(fromEstimate) && fromEstimate > 0 ? fromEstimate : null;
});

const yieldOnInvested = computed(() => {
  if (yearly.value == null || investedAmount.value == null) return null;
  return yearly.value / investedAmount.value;
});

const payers = computed(() => {
  const totalYearly = yearly.value;
  const bookInvested = investedAmount.value;
  return (props.estimate?.payers || []).map((row) => {
    const rowYearly = Number(row.yearly);
    const rowMonthly = Number.isFinite(Number(row.monthly))
      ? Number(row.monthly)
      : (Number.isFinite(rowYearly) ? rowYearly / 12 : null);
    const ofBook = totalYearly > 0 && Number.isFinite(rowYearly)
      ? rowYearly / totalYearly
      : null;
    // Always vs the whole book cost — same meaning as the summary "% of invested".
    const ofInvested = bookInvested > 0 && Number.isFinite(rowYearly)
      ? rowYearly / bookInvested
      : null;
    return {
      ...row,
      yearly: Number.isFinite(rowYearly) ? rowYearly : null,
      monthly: rowMonthly,
      ofBook,
      ofInvested,
    };
  });
});

const cover = computed(() => dividendLifestyleCover(monthly.value));

let previousOverflow = '';

function lockScroll(lock) {
  if (typeof document === 'undefined') return;
  if (lock) {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  } else {
    document.body.style.overflow = previousOverflow;
  }
}

function close() {
  emit('close');
}

function moneyLine(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return rupees(rupeeWhole(value));
}

function pct(value) {
  return percentText(value) || '—';
}

function analystTo(symbol) {
  return location({ name: profile.value.routes.analyst, params: { symbol } });
}

function onKey(event) {
  if (!props.open || event.key !== 'Escape') return;
  event.preventDefault();
  close();
}

watch(() => props.open, async (open) => {
  lockScroll(open);
  if (open) {
    await nextTick();
    closeBtn.value?.focus?.();
  }
});

onMounted(() => {
  window.addEventListener('keydown', onKey);
  if (props.open) lockScroll(true);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKey);
  lockScroll(false);
});
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="div-root">
      <div class="div-backdrop" @click="close" />
      <aside class="div-drawer" role="dialog" aria-modal="true" aria-labelledby="dividend-drawer-title">
        <header class="div-drawer__head">
          <div>
            <p class="div-drawer__eyebrow">Cash the book already throws off</p>
            <h2 id="dividend-drawer-title">Dividends / year</h2>
          </div>
          <button ref="closeBtn" type="button" class="div-drawer__close" aria-label="Close" @click="close">✕</button>
        </header>

        <div class="div-drawer__body">
          <section v-if="yearly != null" class="div-hero" aria-label="Dividend snapshot">
            <p class="div-hero__kicker">{{ cover?.tagline || 'Passive slice' }}</p>
            <p class="div-hero__month">
              <span>{{ moneyLine(monthly) }}</span>
              <small>/ month</small>
            </p>
            <p class="div-hero__year">{{ moneyLine(yearly) }} across the year · split evenly for the picture, paid on real ex-dates</p>
          </section>

          <table v-if="yearly != null" class="div-table div-table--summary">
            <caption class="sr-only">Dividend totals</caption>
            <thead>
              <tr>
                <th scope="col">Yearly</th>
                <th scope="col" class="div-table__focus">Monthly</th>
                <th scope="col">% of invested</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{{ moneyLine(yearly) }}</td>
                <td class="div-table__focus">{{ moneyLine(monthly) }}</td>
                <td>
                  <strong>{{ pct(yieldOnInvested) }}</strong>
                  <span v-if="investedAmount != null" class="div-table__hint">of {{ moneyLine(investedAmount) }} invested</span>
                </td>
              </tr>
            </tbody>
          </table>

          <section v-if="cover" class="div-life" aria-label="What this monthly cash could cover">
            <h3>{{ rupees(cover.headline) }}</h3>
            <p class="div-life__line">{{ rupees(cover.line) }}</p>
            <ul v-if="cover.covered.length" class="div-life__grid">
              <li v-for="(bill, index) in cover.covered" :key="`${bill.id}-${index}`" :style="{ '--i': index }">
                <span class="div-life__mark" aria-hidden="true">✓</span>
                <div>
                  <strong>{{ rupees(bill.label) }}</strong>
                  <span>{{ moneyLine(bill.amount) }}</span>
                </div>
              </li>
            </ul>
            <p class="div-life__note">Every rupee of this month is spoken for above. Rough India urban feel — not your actual bills, not advice.</p>
          </section>

          <section class="div-source" aria-label="Where the dividend comes from">
            <h3>Where it comes from</h3>
            <p>Largest payer first. Yearly is shares × last-year dividend per share.</p>

            <div v-if="payers.length" class="div-table-wrap">
              <table class="div-table">
                <caption class="sr-only">Dividend by holding</caption>
                <thead>
                  <tr>
                    <th scope="col">Holding</th>
                    <th scope="col" class="num">Yearly</th>
                    <th scope="col" class="num">Monthly</th>
                    <th scope="col" class="num">% of invested</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in payers" :key="row.symbol">
                    <th scope="row">
                      <RouterLink :to="analystTo(row.symbol)">{{ row.symbol }}</RouterLink>
                      <span v-if="row.name" class="div-table__name">{{ row.name }}</span>
                    </th>
                    <td class="num">{{ moneyLine(row.yearly) }}</td>
                    <td class="num">{{ moneyLine(row.monthly) }}</td>
                    <td class="num">
                      {{ pct(row.ofInvested) }}
                      <span v-if="row.ofBook != null" class="div-table__hint">{{ pct(row.ofBook) }} of dividend</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else>No holding has a dividend from the last year.</p>
          </section>
        </div>
      </aside>
    </div>
  </Teleport>
</template>

<style scoped>
.div-root { position: fixed; inset: 0; z-index: 80; }
.div-backdrop { position: absolute; inset: 0; background: rgba(28, 43, 36, 0.45); }
.div-drawer {
  position: absolute;
  top: 0;
  right: 0;
  width: min(520px, 100vw);
  height: 100%;
  background:
    radial-gradient(90% 42% at 100% 0%, color-mix(in oklab, var(--hs-green) 14%, transparent), transparent 58%),
    var(--hs-card, #fff);
  border-left: 1px solid var(--hs-border, var(--line));
  color: var(--hs-ink, var(--ink));
  font-family: 'DM Sans', sans-serif;
  display: flex;
  flex-direction: column;
  box-shadow: -12px 0 32px rgba(28, 43, 36, 0.12);
}
.div-drawer__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 20px 14px;
  border-bottom: 1px solid var(--hs-border, var(--line));
  flex-shrink: 0;
}
.div-drawer__eyebrow {
  margin: 0 0 6px;
  color: var(--hs-ink-3, var(--ink-soft));
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.div-drawer__head h2 {
  margin: 0;
  font-size: 1.375rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.2;
}
.div-drawer__close {
  width: 44px;
  height: 44px;
  min-height: 44px;
  border: none;
  background: transparent;
  color: var(--hs-ink, var(--ink));
  font-size: 18px;
  cursor: pointer;
  border-radius: var(--hs-radius-btn, 12px);
  flex-shrink: 0;
}
.div-drawer__close:focus-visible {
  outline: 2px solid var(--hs-green);
  outline-offset: 2px;
}
.div-drawer__body {
  padding: 1.25rem 1.25rem calc(1.75rem + var(--safe-bottom, 0px));
  overflow: auto;
  display: grid;
  gap: 1.5rem;
  align-content: start;
}
.div-drawer__body > * { min-width: 0; }
.div-drawer h3 {
  margin: 0 0 0.4rem;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--hs-ink, var(--ink));
}

/* 1. Monthly cash lands first — typographic, not a decorative card */
.div-hero {
  display: grid;
  gap: 0.4rem;
  padding: 0.15rem 0 0.15rem 0.9rem;
  border-left: 3px solid var(--hs-green);
  background: transparent;
}
.div-hero__kicker {
  margin: 0;
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--hs-green);
}
.div-hero__month {
  margin: 0;
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.4rem 0.5rem;
  font-variant-numeric: tabular-nums;
  color: var(--hs-ink, var(--ink));
}
.div-hero__month span {
  font-size: clamp(2rem, 5vw, 2.6rem);
  font-weight: 800;
  letter-spacing: -0.045em;
  line-height: 0.95;
}
.div-hero__month small {
  color: var(--hs-ink-3, var(--ink-soft));
  font-size: 0.9rem;
  font-weight: 600;
}
.div-hero__year {
  margin: 0.15rem 0 0;
  color: var(--hs-ink-3, var(--ink-soft));
  font-size: 0.8125rem;
  line-height: 1.45;
  max-width: 36ch;
}

/* 2. Clear totals strip — monthly column is the scan anchor */
.div-table-wrap {
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  margin: 0 -0.15rem;
  padding: 0 0.15rem;
}
.div-table {
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}
.div-table th,
.div-table td {
  padding: 0.75rem 0.5rem;
  border-bottom: 1px solid var(--hs-border, var(--line));
  text-align: left;
  vertical-align: top;
  font-size: 0.875rem;
  line-height: 1.35;
}
.div-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--hs-card, #fff);
  color: var(--hs-ink-3, var(--ink-soft));
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding-top: 0.35rem;
  padding-bottom: 0.55rem;
  border-bottom-color: color-mix(in oklab, var(--hs-ink) 18%, var(--hs-border, var(--line)));
}
.div-table .num { text-align: right; }
.div-table--summary {
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  background: color-mix(in oklab, var(--hs-green) 5%, var(--hs-card, #fff));
  border: 1px solid color-mix(in oklab, var(--hs-green) 16%, var(--hs-border, var(--line)));
  border-radius: var(--hs-radius-btn, 12px);
}
.div-table--summary th,
.div-table--summary td {
  width: 33.333%;
  padding: 0.7rem 0.75rem;
  border-bottom: none;
  vertical-align: bottom;
}
.div-table--summary thead th {
  background: transparent;
  padding-top: 0.75rem;
  padding-bottom: 0.35rem;
  border-bottom: 1px solid color-mix(in oklab, var(--hs-green) 14%, var(--hs-border, var(--line)));
}
.div-table--summary thead th:first-child { border-top-left-radius: var(--hs-radius-btn, 12px); }
.div-table--summary thead th:last-child { border-top-right-radius: var(--hs-radius-btn, 12px); }
.div-table--summary tbody td:first-child { border-bottom-left-radius: var(--hs-radius-btn, 12px); }
.div-table--summary tbody td:last-child { border-bottom-right-radius: var(--hs-radius-btn, 12px); }
.div-table--summary tbody td {
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  padding-top: 0.55rem;
  padding-bottom: 0.85rem;
}
.div-table--summary .div-table__focus {
  color: var(--hs-green);
}
.div-table--summary td.div-table__focus {
  font-size: 1.2rem;
  font-weight: 800;
}
.div-table--summary td strong {
  font-size: 1.05rem;
  font-weight: 800;
  color: var(--hs-ink, var(--ink));
}
.div-table__hint {
  display: block;
  margin-top: 0.2rem;
  color: var(--hs-ink-3, var(--ink-soft));
  font-size: 0.6875rem;
  font-weight: 500;
  letter-spacing: 0;
  line-height: 1.35;
}
.div-table__name {
  display: block;
  margin-top: 0.15rem;
  color: var(--hs-ink-3, var(--ink-soft));
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1.3;
}
.div-table tbody th {
  font-weight: 700;
  color: var(--hs-ink, var(--ink));
}
.div-table tbody th a {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: color-mix(in oklab, var(--hs-green) 45%, transparent);
  text-underline-offset: 2px;
}
.div-table tbody th a:hover {
  color: var(--hs-green);
}
.div-table tbody tr:last-child th,
.div-table tbody tr:last-child td {
  border-bottom: none;
}
.div-source .div-table tbody tr:hover th,
.div-source .div-table tbody tr:hover td {
  background: color-mix(in oklab, var(--hs-green) 4%, transparent);
}

/* 3. Vivid lifestyle coverage — ink plane, rows not nested cards */
.div-source > p,
.div-life__line,
.div-life__note {
  margin: 0;
  color: var(--hs-ink-2, var(--ink-soft));
  font-size: 0.875rem;
  line-height: 1.45;
}
.div-source > p { margin-bottom: 0.65rem; }
.div-life {
  display: grid;
  gap: 0.7rem;
  padding: 1.15rem 1.15rem 1.05rem;
  border-radius: var(--hs-radius-card, 20px);
  background:
    radial-gradient(80% 70% at 0% 0%, color-mix(in oklab, var(--hs-green) 35%, transparent), transparent 55%),
    var(--hs-ink, #1c2b24);
  color: #f4f7f4;
}
.div-life h3 {
  color: #f4f7f4;
  font-size: 1.2rem;
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.25;
  margin-bottom: 0;
}
.div-life__line {
  color: rgba(244, 247, 244, 0.78);
  font-size: 0.875rem;
}
.div-life__grid {
  list-style: none;
  margin: 0.15rem 0 0;
  padding: 0;
  display: grid;
  gap: 0;
  border-top: 1px solid rgba(244, 247, 244, 0.12);
}
.div-life__grid li {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.7rem;
  align-items: center;
  padding: 0.7rem 0;
  border-bottom: 1px solid rgba(244, 247, 244, 0.1);
  background: transparent;
  border-radius: 0;
}
.div-life__grid li:last-child { border-bottom: none; }
.div-life__mark {
  width: 1.25rem;
  height: 1.25rem;
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: color-mix(in oklab, var(--hs-green) 72%, #3d9b6e);
  color: #fff;
  font-size: 0.7rem;
  font-weight: 700;
  line-height: 1;
}
.div-life__grid strong {
  display: block;
  text-transform: capitalize;
  font-size: 0.9375rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.div-life__grid div > span {
  display: block;
  margin-top: 0.1rem;
  color: rgba(244, 247, 244, 0.62);
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}
.div-life__note {
  color: rgba(244, 247, 244, 0.48);
  font-size: 0.71875rem;
  line-height: 1.4;
}

/* 4. Holdings — quieter after the story */
.div-source h3 { margin-bottom: 0.25rem; }

@media (prefers-reduced-motion: no-preference) {
  .div-drawer { animation: div-in 220ms ease; }
  .div-life__grid li {
    animation: div-pop 280ms ease both;
    animation-delay: calc(var(--i, 0) * 40ms);
  }
}
@keyframes div-in { from { transform: translateX(100%); } to { transform: translateX(0); } }
@keyframes div-pop {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (max-width: 640px) {
  .div-drawer {
    top: auto;
    bottom: 0;
    left: 0;
    width: 100%;
    height: auto;
    max-height: 92vh;
    border-left: none;
    border-top: 1px solid var(--hs-border, var(--line));
    border-radius: var(--hs-radius-card, 20px) var(--hs-radius-card, 20px) 0 0;
    box-shadow: 0 -8px 28px rgba(28, 43, 36, 0.14);
  }
  .div-drawer__head {
    position: relative;
    padding: 1.15rem 1rem 12px;
  }
  .div-drawer__head::before {
    content: '';
    position: absolute;
    top: 8px;
    left: 50%;
    width: 36px;
    height: 4px;
    border-radius: 999px;
    background: color-mix(in oklab, var(--hs-ink) 18%, transparent);
    transform: translateX(-50%);
  }
  .div-drawer__body {
    padding: 1rem 1rem calc(1.25rem + var(--safe-bottom, 0px));
    gap: 1.25rem;
  }
  .div-hero {
    padding-left: 0.75rem;
  }
  .div-hero__month span {
    font-size: clamp(1.85rem, 8vw, 2.25rem);
  }
  .div-table--summary th,
  .div-table--summary td {
    padding-left: 0.55rem;
    padding-right: 0.55rem;
  }
  .div-table--summary tbody td { font-size: 0.9375rem; }
  .div-table--summary td.div-table__focus { font-size: 1.05rem; }
  .div-table th,
  .div-table td {
    padding: 0.65rem 0.4rem;
    font-size: 0.8125rem;
  }
  .div-life {
    padding: 1rem 0.95rem 0.95rem;
    border-radius: 16px;
  }
  .div-life h3 { font-size: 1.1rem; }
  @media (prefers-reduced-motion: no-preference) {
    .div-drawer { animation-name: div-up; }
  }
  @keyframes div-up { from { transform: translateY(100%); } to { transform: translateY(0); } }
}
</style>
