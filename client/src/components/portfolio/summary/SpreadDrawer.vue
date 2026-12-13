<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { formatINR } from '../../../services/portfolio/summaryCopy.js';
import { buildSpreadDrawerState } from '../../../services/portfolio/spread/spreadDrawerModel.js';
import StockIdeaDetail from './StockIdeaDetail.vue';

const props = defineProps({
  open: { type: Boolean, default: false },
  model: { type: Object, required: true },
  stockRouteName: { type: String, default: '' },
});

const emit = defineEmits(['close']);

const closeBtn = ref(null);
const panelRef = ref(null);
const listRef = ref(null);
const rowRefs = ref({});
const detail = ref(null);
const listScrollTop = ref(0);

const state = computed(() => buildSpreadDrawerState({
  model: props.model,
  stockRouteName: props.stockRouteName,
  watchlistAddFn: null,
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
  detail.value = null;
  emit('close');
}

function setRowRef(symbol, el) {
  if (el) rowRefs.value[symbol] = el;
  else delete rowRefs.value[symbol];
}

async function openDetail(row) {
  // TODO(detail-step-5): analyst route exists but lacks insight/sector-growth contract — use drawer detail
  if (listRef.value) listScrollTop.value = listRef.value.scrollTop;
  detail.value = {
    symbol: row.symbol,
    name: row.name || row.symbol,
    sector: row.sector || '',
    reason: row.why || row.reason || '',
  };
}

async function backToList() {
  const symbol = detail.value?.symbol;
  detail.value = null;
  await nextTick();
  if (listRef.value) listRef.value.scrollTop = listScrollTop.value;
  rowRefs.value[symbol]?.focus?.();
}

function onKey(event) {
  if (!props.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    if (detail.value) backToList();
    else close();
    return;
  }
  if (event.key !== 'Tab' || !panelRef.value) return;
  const focusable = panelRef.value.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
  );
  const list = [...focusable].filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null);
  if (!list.length) return;
  const first = list[0];
  const last = list[list.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

watch(() => props.open, async (open) => {
  lockScroll(open);
  if (open) {
    detail.value = null;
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
    <div v-if="open" class="spread-root">
      <div class="spread-backdrop" @click="close" />
      <aside
        ref="panelRef"
        class="spread-drawer"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="detail ? 'stock-idea-title' : 'spread-drawer-title'"
      >
        <template v-if="detail">
          <div class="spread-drawer__detail">
            <StockIdeaDetail
              :symbol="detail.symbol"
              :name="detail.name"
              :sector="detail.sector"
              :reason="detail.reason"
              @back="backToList"
            />
          </div>
        </template>

        <template v-else>
          <header class="spread-drawer__head">
            <h2 id="spread-drawer-title">Where to put {{ state.titleAmount }}</h2>
            <button
              ref="closeBtn"
              type="button"
              class="spread-drawer__close"
              aria-label="Close"
              @click="close"
            >✕</button>
          </header>

          <div class="spread-drawer__body">
            <p class="spread-drawer__how">{{ state.howWeGot }}</p>

            <div class="spread-drawer__strip">
              <p>{{ state.extraHoldingsCount }} new holdings</p>
              <p>About {{ formatINR(state.perHoldingInr) }} each</p>
              <p v-if="state.perHoldingWasCapped">
                Capped so no holding goes above {{ state.capPct }}%.
              </p>
            </div>

            <p
              v-if="state.showHonestyNote"
              class="spread-drawer__honesty"
            >{{ state.honestyNote }}</p>

            <h3>Ideas to research</h3>
            <p class="spread-drawer__sub">Not in your portfolio today. Spread across different sectors.</p>

            <ul
              v-if="state.candidates.length"
              ref="listRef"
              class="spread-drawer__list"
              :class="{ 'is-scroll': state.candidates.length > 8 }"
            >
              <li v-for="row in state.candidates" :key="row.symbol" class="spread-drawer__row">
                <button
                  type="button"
                  class="spread-drawer__main"
                  :ref="(el) => setRowRef(row.symbol, el)"
                  @click="openDetail(row)"
                >
                  <span class="spread-drawer__line1">
                    <strong>{{ row.symbol }}</strong>
                    <span v-if="row.name && row.name !== row.symbol">{{ row.name }}</span>
                  </span>
                  <span class="spread-drawer__line2">
                    <span class="spread-drawer__sector">{{ row.sector }}</span>
                  </span>
                  <span class="spread-drawer__why"><strong>Why. </strong>{{ row.why || row.reason }}</span>
                  <span class="spread-drawer__chevron" aria-hidden="true">›</span>
                </button>
              </li>
            </ul>
            <p v-else class="spread-drawer__empty">
              No new ideas to show from your stock list. Try adding stocks from your own research.
            </p>
          </div>

          <footer class="spread-drawer__foot">
            <p class="spread-drawer__disclaimer">Informational only. Not investment advice.</p>
          </footer>
        </template>
      </aside>
    </div>
  </Teleport>
</template>

<style scoped>
.spread-root {
  position: fixed;
  inset: 0;
  z-index: 80;
}

.spread-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(28, 43, 36, 0.45);
}

.spread-drawer {
  position: absolute;
  top: 0;
  right: 0;
  width: 440px;
  max-width: 100vw;
  height: 100%;
  background: var(--hs-card);
  border-left: 1px solid var(--hs-border);
  color: var(--hs-ink);
  font-family: 'DM Sans', sans-serif;
  display: flex;
  flex-direction: column;
  box-shadow: -12px 0 32px rgba(28, 43, 36, 0.12);
}

.spread-drawer__detail {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  padding: 16px 20px 20px;
  overflow: hidden;
}

.spread-drawer__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 20px 12px;
  border-bottom: 1px solid var(--hs-border);
  flex-shrink: 0;
}

.spread-drawer__head h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.25;
}

.spread-drawer__close {
  width: 44px;
  height: 44px;
  min-height: 44px;
  border: none;
  background: transparent;
  color: var(--hs-ink);
  font-size: 18px;
  cursor: pointer;
  border-radius: 8px;
  flex-shrink: 0;
}

.spread-drawer__body {
  padding: 16px 20px 24px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
  min-height: 0;
}

.spread-drawer__how {
  margin: 0;
  font-size: 14px;
  line-height: 1.45;
  color: var(--hs-ink-2);
}

.spread-drawer__strip {
  background: var(--hs-card);
  border: 1px solid var(--hs-border);
  border-radius: 12px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 15px;
}

.spread-drawer__strip p { margin: 0; }

.spread-drawer__honesty {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--hs-amber-chip-bg);
  color: var(--hs-amber-chip-tx);
  font-size: 14px;
  line-height: 1.4;
}

.spread-drawer__body h3 {
  margin: 4px 0 0;
  font-size: 16px;
  font-weight: 700;
}

.spread-drawer__sub {
  margin: 0;
  font-size: 13px;
  color: var(--hs-ink-3);
}

.spread-drawer__list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.spread-drawer__list.is-scroll {
  overflow-y: auto;
  flex: 1;
  min-height: 0;
}

.spread-drawer__row {
  border-bottom: 1px solid var(--hs-border);
}

.spread-drawer__main {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 14px 28px 14px 0;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: inherit;
  font-family: inherit;
  min-height: 44px;
  border-radius: 8px;
}

.spread-drawer__main:hover {
  background: var(--hs-bg);
}

.spread-drawer__main:focus-visible {
  outline: 2px solid var(--hs-green);
  outline-offset: 2px;
}

.spread-drawer__line1 {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
}

.spread-drawer__line1 strong { font-size: 16px; }

.spread-drawer__line1 span {
  font-size: 14px;
  color: var(--hs-ink-3);
}

.spread-drawer__line2 {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  color: var(--hs-ink-3);
}

.spread-drawer__why {
  display: block;
  font-size: 14px;
  line-height: 1.45;
  color: var(--hs-ink);
}

.spread-drawer__why strong {
  font-weight: 700;
}

.spread-drawer__sector {
  background: var(--hs-amber-chip-bg);
  border-radius: 999px;
  padding: 4px 10px;
  color: var(--hs-ink);
}

.spread-drawer__chevron {
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 22px;
  color: var(--hs-ink-3);
}

.spread-drawer__empty {
  margin: 8px 0 0;
  font-size: 14px;
  color: var(--hs-ink-2);
  line-height: 1.45;
}

.spread-drawer__foot {
  border-top: 1px solid var(--hs-border);
  padding: 16px 20px 20px;
  flex-shrink: 0;
}

.spread-drawer__disclaimer {
  margin: 0;
  font-size: 13px;
  color: var(--hs-ink-3);
}

@media (prefers-reduced-motion: no-preference) {
  .spread-drawer {
    animation: spread-in 200ms ease;
  }
}

@keyframes spread-in {
  from { transform: translateX(100%); }
  to { transform: translateX(0); }
}

@media (max-width: 640px) {
  .spread-drawer {
    top: auto;
    bottom: 0;
    right: 0;
    left: 0;
    width: 100%;
    height: auto;
    max-height: 90vh;
    border-left: none;
    border-top: 1px solid var(--hs-border);
    border-radius: 20px 20px 0 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    .spread-drawer {
      animation-name: spread-up;
    }
  }

  @keyframes spread-up {
    from { transform: translateY(100%); }
    to { transform: translateY(0); }
  }
}
</style>
