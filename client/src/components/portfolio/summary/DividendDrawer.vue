<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useRupeePrivacy } from '../../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../../composables/useTickertapeBook.js';
import { percentText, rupeeWhole } from '../../../services/portfolio/metrics.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  estimate: { type: Object, default: null },
});

const emit = defineEmits(['close']);

const closeBtn = ref(null);
const { rupees } = useRupeePrivacy();
const { profile } = useShareMarket();
const { location } = useTickertapeBook();

const payers = computed(() => props.estimate?.payers || []);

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
  if (value == null) return 'Not known';
  return rupees(rupeeWhole(value));
}

function pct(value) {
  return percentText(value) || 'Not known';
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
          <h2 id="dividend-drawer-title">Dividends / year</h2>
          <button ref="closeBtn" type="button" class="div-drawer__close" aria-label="Close" @click="close">✕</button>
        </header>
        <div class="div-drawer__body">
          <p>
            About {{ moneyLine(estimate?.monthly) }} a month.
            That is the year split into 12 equal parts. The cash does not arrive on the same date every month.
          </p>
          <ul class="div-drawer__facts">
            <li>
              <span>Of the money you invested</span>
              <strong>{{ pct(estimate?.yieldOnInvested) }}</strong>
            </li>
            <li>
              <span>Of what the shares are worth today</span>
              <strong>{{ pct(estimate?.yieldOnValue) }}</strong>
            </li>
            <li v-if="estimate?.invested != null">
              <span>Money invested</span>
              <strong>{{ moneyLine(estimate.invested) }}</strong>
            </li>
          </ul>
          <h3>Where it comes from</h3>
          <p>Largest dividend first. Each line is the number of shares times the dividend per share from the last year.</p>
          <ol v-if="payers.length">
            <li v-for="row in payers" :key="row.symbol">
              <div class="div-drawer__name">
                <RouterLink :to="analystTo(row.symbol)">{{ row.symbol }}</RouterLink>
                <span v-if="row.name">{{ row.name }}</span>
              </div>
              <p class="div-drawer__money">
                {{ moneyLine(row.yearly) }} a year
                <span>About {{ moneyLine(row.monthly) }} a month</span>
              </p>
              <p class="div-drawer__detail">
                {{ pct(row.share) }} of this dividend
                <template v-if="row.onInvested != null">
                  · {{ pct(row.onInvested) }} of the {{ moneyLine(row.invested) }} you invested here
                </template>
              </p>
            </li>
          </ol>
          <p v-else>No holding has a dividend from the last year.</p>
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
.div-drawer__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 20px 12px;
  border-bottom: 1px solid var(--hs-border, var(--line));
}
.div-drawer__head h2 { margin: 0; font-size: 22px; font-weight: 700; line-height: 1.25; }
.div-drawer__close {
  width: 44px;
  height: 44px;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 18px;
  cursor: pointer;
  border-radius: 8px;
}
.div-drawer__body { padding: 16px 20px 24px; overflow: auto; display: grid; gap: 12px; }
.div-drawer__body > p,
.div-drawer__money,
.div-drawer__detail,
.div-drawer h3 { margin: 0; }
.div-drawer__body > p,
.div-drawer__name span,
.div-drawer__money { color: var(--hs-ink-2, var(--ink-soft)); font-size: 14px; line-height: 1.45; }
.div-drawer h3 { font-size: 16px; }
.div-drawer__facts {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.div-drawer__facts li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: baseline;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--hs-border, var(--line));
}
.div-drawer__facts span { color: var(--hs-ink-2, var(--ink-soft)); font-size: 14px; }
.div-drawer ol { list-style: none; margin: 0; padding: 0; }
.div-drawer ol li {
  display: grid;
  gap: 4px;
  padding: 14px 0;
  border-bottom: 1px solid var(--hs-border, var(--line));
}
.div-drawer__name { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; }
.div-drawer__name a { color: inherit; font-weight: 700; font-size: 16px; }
.div-drawer__money span { margin-left: 12px; }
.div-drawer__detail { color: var(--hs-ink, var(--ink)); font-size: 14px; line-height: 1.45; }
@media (prefers-reduced-motion: no-preference) {
  .div-drawer { animation: div-in 200ms ease; }
}
@keyframes div-in { from { transform: translateX(100%); } to { transform: translateX(0); } }
@media (max-width: 640px) {
  .div-drawer {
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
    .div-drawer { animation-name: div-up; }
  }
  @keyframes div-up { from { transform: translateY(100%); } to { transform: translateY(0); } }
}
</style>
