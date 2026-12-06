<script setup>
import { computed } from 'vue';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import ConcentrationStrip from './ConcentrationStrip.vue';
import HoldingsLeaderboard from './HoldingsLeaderboard.vue';
import StockDeepDive from './StockDeepDive.vue';
import StockRail from './StockRail.vue';
import StrategySettings from './StrategySettings.vue';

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
</script>

<template>
  <div class="play">
  <p v-if="briefState === 'error'" class="form-error" role="alert">{{ briefError }}</p>
  <p v-else-if="briefState === 'loading'" class="play-quiet">Checking published targets…</p>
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
    <StockRail
      :items="rows.map((row) => ({ symbol: row.playbook.symbol, call: row.playbook.call }))"
      :active="active"
      @select="toggle"
    />
    <StockDeepDive
      v-if="activeRow"
      :key="activeRow.playbook.symbol"
      :position="activeRow.position"
      :playbook="activeRow.playbook"
      open
      :thesis="theses[activeRow.playbook.symbol] || ''"
      :money="money"
      @toggle="toggle(activeRow.playbook.symbol)"
      @thesis="emit('thesis', activeRow.playbook.symbol, $event)"
    />
    <p v-if="!activeRow && ranked.sequence" class="play-strip">{{ ranked.sequence.note }}</p>
    <p class="mcp-note">Informational only. Not investment advice. Rules and thresholds are shown and editable.</p>
  </template>
  <p v-else>No symbol has come back yet.</p>
  </div>
</template>
