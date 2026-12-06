<script setup>
import { computed } from 'vue';
import { usePortfolioInsights } from '../../composables/usePortfolioInsights.js';
import { buildSummaryViewModel } from '../../services/portfolio/summaryViewModel.js';
import SyncStrip from './SyncStrip.vue';
import HealthSummary from './summary/HealthSummary.vue';

const props = defineProps({
  holdings: { type: Array, default: () => [] },
  cash: { default: null },
  news: { type: Array, default: () => [] },
  events: { type: Array, default: () => [] },
  margins: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  expired: { type: Boolean, default: false },
  broker: { type: String, default: 'Broker' },
  syncedAt: { type: String, default: '' },
  busy: { type: Boolean, default: false },
});

defineEmits(['refresh', 'disconnect', 'connect']);

const source = computed(() => ({
  holdings: props.holdings,
  cash: props.cash,
  news: props.news,
  events: props.events,
  margins: props.margins,
}));
const { view } = usePortfolioInsights(source);
const healthModel = computed(() => buildSummaryViewModel(view.value));
</script>

<template>
  <div v-if="loading" class="portfolio-skeleton" role="status" aria-label="Loading the summary">
    <span />
    <span />
    <span />
  </div>

  <section v-else-if="expired" class="portfolio-reconnect">
    <h3>Connect again</h3>
    <p>The saved copy is still the last download. Connect again to download a new one.</p>
    <div class="mcp-actions">
      <button type="button" class="btn btn--primary" :disabled="busy" @click="$emit('connect')">Connect</button>
    </div>
    <SyncStrip
      :broker="broker"
      :synced-at="syncedAt"
      :busy="busy"
      :show-disconnect="false"
      @refresh="$emit('refresh')"
      @disconnect="$emit('disconnect')"
    />
  </section>

  <div v-else class="portfolio-summary">
    <HealthSummary :model="healthModel" :pillars="view.score?.pillars || []" />
    <SyncStrip
      :broker="broker"
      :synced-at="syncedAt"
      :busy="busy"
      :show-disconnect="false"
      @refresh="$emit('refresh')"
      @disconnect="$emit('disconnect')"
    />
  </div>
</template>
