<script setup>
import { computed, ref, watch } from 'vue';
import { getAssessments } from '../../assess/assessmentService.js';
import { keepReadyAssessment, loadingAssessment } from '../../assess/shape.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import ConcentrationStrip from './ConcentrationStrip.vue';
import HoldingActionCard from './HoldingActionCard.vue';
import HoldingsLeaderboard from './HoldingsLeaderboard.vue';
import StrategySettings from './StrategySettings.vue';
import { toActionViewModel } from './holdingActionViewModel.js';

const props = defineProps({
  ranked: { type: Object, required: true },
  briefState: { type: String, default: 'idle' },
  briefError: { type: String, default: '' },
  settings: { type: Object, required: true },
  drawerOpen: { type: Boolean, default: false },
  active: { type: String, default: '' },
  theses: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['preset', 'threshold', 'thesis', 'select', 'drawer']);
const { money } = useRupeePrivacy();
const rows = computed(() => (props.ranked.top || []).map((position, index) => ({
  position,
  playbook: props.ranked.playbooks[index],
})));
const activeRow = computed(() => rows.value.find((row) => row.playbook.symbol === props.active) || null);

const today = computed(() => {
  const asOf = props.ranked?.book?.asOf;
  if (asOf && /^\d{4}-\d{2}-\d{2}/.test(asOf)) return asOf.slice(0, 10);
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
});

const assessments = ref({
  valuation: loadingAssessment('valuation'),
  quality: loadingAssessment('quality'),
  trend: loadingAssessment('trend'),
});
let assessToken = 0;
let shownSymbol = '';

const usingSavedTargets = computed(() => rows.value.some((row) => row.playbook?.published?.fromCache === true));

const chips = computed(() => rows.value.map((row) => {
  const call = row.playbook?.call || '';
  let label = '';
  if (call === 'TRIM' || call === 'EXIT') label = 'Trim';
  else if (call === 'REVIEW') label = 'Review';
  return {
    symbol: row.playbook.symbol,
    call,
    label,
    tone: label ? 'action' : 'plain',
  };
}));

const activeModel = computed(() => {
  if (!activeRow.value) return null;
  return toActionViewModel(holdingFrom(activeRow.value), today.value, assessments.value);
});

function holdingFrom(row) {
  return {
    ticker: row.playbook.symbol,
    symbol: row.playbook.symbol,
    name: row.position?.name || row.playbook?.name || row.playbook.symbol,
    price: row.position?.price,
    shares: row.position?.quantity,
    avg: row.position?.averagePrice,
    value: row.position?.value,
    weight: row.playbook.weight,
    cap: row.playbook.nameCap ?? row.playbook.thresholds?.W_CAP ?? props.settings?.thresholds?.W_CAP,
    heavyweight: row.playbook.heavyweight === true,
    benchWeight: row.playbook.benchWeight,
    benchLabel: row.playbook.benchLabel,
    steps: row.playbook.steps,
    ratings: row.playbook.published?.ratings,
    published: row.playbook.published,
    reviewOn: row.playbook.reviewOn,
    call: row.playbook.call,
    rule: row.playbook.rule,
    detail: row.playbook.detail,
    notAssessed: row.playbook.notAssessed,
    playbook: row.playbook,
  };
}

function hasReady(value) {
  return ['valuation', 'quality', 'trend'].some((key) => value?.[key]?.state === 'ready');
}

async function loadAssessments(symbol, { bypassCache = false } = {}) {
  if (!symbol) return;
  const token = ++assessToken;
  const previous = shownSymbol === symbol ? assessments.value : null;
  shownSymbol = symbol;
  if (!hasReady(previous)) {
    assessments.value = {
      valuation: loadingAssessment('valuation'),
      quality: loadingAssessment('quality'),
      trend: loadingAssessment('trend'),
    };
  }
  const result = await getAssessments(symbol, today.value, { bypassCache });
  if (token !== assessToken) return;
  assessments.value = {
    valuation: keepReadyAssessment(previous?.valuation, result.valuation),
    quality: keepReadyAssessment(previous?.quality, result.quality),
    trend: keepReadyAssessment(previous?.trend, result.trend),
  };
}

watch(
  () => props.active,
  (symbol) => {
    if (symbol) loadAssessments(symbol);
  },
  { immediate: true },
);

function toggle(symbol) {
  if (props.active === symbol) {
    emit('select', rows.value[0]?.playbook.symbol || '');
    return;
  }
  emit('select', symbol);
}

function toggleRules() {
  emit('drawer', !props.drawerOpen);
}

function onRaiseCap() {
  const weight = activeRow.value?.playbook?.weight;
  if (weight == null || !Number.isFinite(Number(weight))) return;
  emit('threshold', 'W_CAP', Number(weight));
}

function onRetryAssess() {
  if (props.active) loadAssessments(props.active, { bypassCache: true });
}

// TODO(wire): sell-now, mark-done, remind
function noopWire() {}
</script>

<template>
  <div class="play">
  <p v-if="briefState === 'error'" class="form-error" role="alert">{{ briefError }}</p>
  <p v-else-if="briefState === 'loading'" class="play-quiet">Checking published targets…</p>
  <p v-else-if="usingSavedTargets" class="play-quiet">Showing the last saved targets.</p>
  <template v-if="rows.length">
    <div class="play-tools">
      <button
        type="button"
        class="btn btn--ghost"
        :aria-expanded="drawerOpen"
        @click="toggleRules"
      >
        Rules
      </button>
    </div>
    <StrategySettings
      :open="drawerOpen"
      :preset="settings.preset"
      :thresholds="settings.thresholds"
      @close="emit('drawer', false)"
      @preset="emit('preset', $event)"
      @threshold="(key, value) => emit('threshold', key, value)"
    />
    <template v-if="!activeRow">
      <HoldingsLeaderboard :rows="rows" :money="money" @select="toggle" />
      <ConcentrationStrip :positions="ranked.top" :portfolio-value="ranked.book.portfolioValue" />
    </template>

    <div class="hac-chips" role="tablist" aria-label="Largest holdings">
      <button
        v-for="chip in chips"
        :key="chip.symbol"
        type="button"
        class="hac-chip"
        :class="{ 'is-on': chip.symbol === active, 'is-action': chip.tone === 'action' }"
        role="tab"
        :aria-selected="chip.symbol === active"
        @click="toggle(chip.symbol)"
      >
        <span class="hac-chip__dot" :class="{ 'is-muted': !chip.label }" aria-hidden="true" />
        <span class="hac-chip__sym">{{ chip.symbol }}</span>
        <span v-if="chip.label" class="hac-chip__label">{{ chip.label }}</span>
      </button>
    </div>

    <HoldingActionCard
      v-if="activeRow"
      :key="activeRow.playbook.symbol"
      :model="activeModel"
      @raise-cap="onRaiseCap"
      @sell-now="noopWire"
      @mark-done="noopWire"
      @remind="noopWire"
      @retry-assess="onRetryAssess"
    />

    <p v-if="!activeRow && ranked.sequence" class="play-strip">{{ ranked.sequence.note }}</p>
    <p class="mcp-note">Informational only. Not investment advice. Rules and thresholds are shown and editable.</p>
  </template>
  <p v-else>No symbol has come back yet.</p>
  </div>
</template>

<style scoped>
.hac-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0 0 1rem;
}

.hac-chip {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0 0.9rem;
  border-radius: 999px;
  border: 1px solid color-mix(in oklab, #17231C 14%, transparent);
  background: #fff;
  color: #17231C;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.hac-chip:focus-visible {
  outline: 2px solid #F2B84B;
  outline-offset: 2px;
}

.hac-chip.is-on {
  background: color-mix(in oklab, #E5695A 16%, #fff);
  border-color: color-mix(in oklab, #E5695A 45%, transparent);
}

.hac-chip__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 999px;
  background: #E5695A;
}

.hac-chip__dot.is-muted {
  background: #9aa39b;
}

.hac-chip__label {
  font-weight: 500;
  color: #5c675f;
}
</style>
