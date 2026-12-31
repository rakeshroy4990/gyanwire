<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useRupeePrivacy } from '../../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../../composables/useTickertapeBook.js';
import { rupeeWhole } from '../../../services/portfolio/metrics.js';
import { missingYieldWhy } from '../../../services/portfolio/yieldGap.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  rows: { type: Array, default: () => [] },
  lastDividends: { type: Object, default: () => ({}) },
});

const emit = defineEmits(['close']);

const closeBtn = ref(null);
const panelRef = ref(null);
const { rupees } = useRupeePrivacy();
const { profile } = useShareMarket();
const { location } = useTickertapeBook();

function bareSymbol(value) {
  return String(value || '').trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
}

const lines = computed(() => (props.rows || []).map((row) => {
  const symbol = bareSymbol(row.symbol);
  return {
    ...row,
    symbol,
    why: missingYieldWhy(row, props.lastDividends?.[symbol]),
  };
}).sort((a, b) => {
  const investedA = Number.isFinite(Number(a.invested)) ? Number(a.invested) : -1;
  const investedB = Number.isFinite(Number(b.invested)) ? Number(b.invested) : -1;
  return investedB - investedA || a.symbol.localeCompare(b.symbol);
}));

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
  if (value == null) return 'Not on file';
  return rupees(rupeeWhole(value));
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
    <div v-if="open" class="yield-gap-root">
      <div class="yield-gap-backdrop" @click="close" />
      <aside
        ref="panelRef"
        class="yield-gap-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="yield-gap-title"
      >
        <header class="yield-gap-drawer__head">
          <h2 id="yield-gap-title">Holdings with no recorded dividend payout</h2>
          <button
            ref="closeBtn"
            type="button"
            class="yield-gap-drawer__close"
            aria-label="Close"
            @click="close"
          >✕</button>
        </header>

        <div class="yield-gap-drawer__body">
          <p>Sorted by amount invested, largest first. Confirmed zero payouts and holdings without enough dividend data are listed separately.</p>
          <ol v-if="lines.length">
            <li v-for="row in lines" :key="row.symbol">
              <div class="yield-gap-drawer__name">
                <RouterLink :to="analystTo(row.symbol)">{{ row.symbol }}</RouterLink>
                <span v-if="row.name">{{ row.name }}</span>
              </div>
              <p class="yield-gap-drawer__money">
                Invested {{ moneyLine(row.invested) }}
                <span>Now {{ moneyLine(row.value) }}</span>
              </p>
              <p v-if="row.dividendStatus === 'no-payout'" class="yield-gap-drawer__why">
                <strong>No payout. </strong>
                The available data gives {{ row.symbol }} an annual dividend estimate of ₹0, so it contributes nothing to Dividends / year.
              </p>
              <p v-else class="yield-gap-drawer__why">
                <strong>Why. </strong>
                <template v-if="row.why.date && row.why.stale">
                  {{ row.why.symbol }} last paid {{ moneyLine(row.why.amount) }} on {{ row.why.date }}.
                  That payment is more than a year old, so it is not in Dividends / year.
                </template>
                <template v-else-if="row.why.date">
                  {{ row.why.symbol }} paid {{ moneyLine(row.why.amount) }} on {{ row.why.date }}.
                  That payment is from the last year, but we could not turn it into a yearly figure, so it is left out of Dividends / year.
                </template>
                <template v-else>
                  {{ row.why.symbol }} has not paid a dividend in the last year, so it is left out of Dividends / year.
                </template>
              </p>
            </li>
          </ol>
          <p v-else>Every holding has a recorded positive annual dividend estimate.</p>
        </div>
      </aside>
    </div>
  </Teleport>
</template>

<style scoped>
.yield-gap-root {
  position: fixed;
  inset: 0;
  z-index: 80;
}

.yield-gap-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(28, 43, 36, 0.45);
}

.yield-gap-drawer {
  position: absolute;
  top: 0;
  right: 0;
  width: 440px;
  max-width: 100vw;
  height: 100%;
  background: var(--hs-card, #fff);
  border-left: 1px solid var(--hs-border, var(--line));
  color: var(--hs-ink, var(--ink));
  display: flex;
  flex-direction: column;
  box-shadow: -12px 0 32px rgba(28, 43, 36, 0.12);
}

.yield-gap-drawer__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 20px 12px;
  border-bottom: 1px solid var(--hs-border, var(--line));
}

.yield-gap-drawer__head h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.25;
}

.yield-gap-drawer__close {
  width: 44px;
  height: 44px;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 18px;
  cursor: pointer;
  border-radius: 8px;
}

.yield-gap-drawer__body {
  padding: 16px 20px 24px;
  overflow: auto;
  display: grid;
  gap: 12px;
}

.yield-gap-drawer__body > p,
.yield-gap-drawer__money,
.yield-gap-drawer__why {
  margin: 0;
  font-size: 14px;
  line-height: 1.45;
}

.yield-gap-drawer__body > p,
.yield-gap-drawer__name span,
.yield-gap-drawer__money {
  color: var(--hs-ink-2, var(--ink-soft));
}

.yield-gap-drawer ol {
  list-style: none;
  margin: 0;
  padding: 0;
}

.yield-gap-drawer li {
  display: grid;
  gap: 4px;
  padding: 14px 0;
  border-bottom: 1px solid var(--hs-border, var(--line));
}

.yield-gap-drawer__name {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
}

.yield-gap-drawer__name a {
  color: inherit;
  font-weight: 700;
  font-size: 16px;
}

.yield-gap-drawer__money span {
  margin-left: 12px;
}

.yield-gap-drawer__why {
  color: var(--hs-ink, var(--ink));
}

@media (prefers-reduced-motion: no-preference) {
  .yield-gap-drawer {
    animation: yield-gap-in 200ms ease;
  }
}

@keyframes yield-gap-in {
  from { transform: translateX(100%); }
  to { transform: translateX(0); }
}

@media (max-width: 640px) {
  .yield-gap-drawer {
    top: auto;
    bottom: 0;
    left: 0;
    width: 100%;
    height: auto;
    max-height: 90vh;
    border-left: none;
    border-top: 1px solid var(--hs-border, var(--line));
    border-radius: 20px 20px 0 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    .yield-gap-drawer {
      animation-name: yield-gap-up;
    }
  }

  @keyframes yield-gap-up {
    from { transform: translateY(100%); }
    to { transform: translateY(0); }
  }
}
</style>
