<script setup>
import { computed, ref } from 'vue';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { usePortfolioInsights } from '../../composables/usePortfolioInsights.js';
import { rupeeWhole } from '../../services/portfolio/metrics.js';
import ActionCard from './ActionCard.vue';
import EvidenceDrawer from './EvidenceDrawer.vue';
import GaugeRow from './GaugeRow.vue';
import GoodBadPanel from './GoodBadPanel.vue';
import InsightCards from './InsightCards.vue';
import KeyStats from './KeyStats.vue';
import ScoreRoadmap from './ScoreRoadmap.vue';
import SyncStrip from './SyncStrip.vue';
import VerdictBanner from './VerdictBanner.vue';
import VisualSnapshot from './VisualSnapshot.vue';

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
const { view, review } = usePortfolioInsights(source);
const { money, rupees, hidden } = useRupeePrivacy();
const drawerOpen = ref(false);
const active = ref(null);

function formatMoney(value) {
  if (hidden.value) return money(value);
  return rupeeWhole(value);
}

function openInsight(insight) {
  if (insight?.evidence && !insight.symbols) {
    active.value = {
      text: insight.title || insight.why || '',
      symbols: insight.evidence.map((row) => row.symbol).filter((symbol) => !String(symbol).startsWith('NEW:')),
    };
  } else {
    active.value = insight;
  }
  drawerOpen.value = true;
}

function openFix(id) {
  const card = view.value.cards.find((item) => item.id === id);
  if (card) openInsight({ text: card.title, symbols: card.evidence.map((row) => row.symbol) });
}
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
      @refresh="$emit('refresh')"
      @disconnect="$emit('disconnect')"
    />
  </section>

  <div v-else class="portfolio-summary">
    <p v-if="view.extras.unpriced" class="portfolio-quiet">
      {{ view.extras.unpriced }} {{ view.extras.unpriced === 1 ? 'holding has' : 'holdings have' }} no price, so {{ view.extras.unpriced === 1 ? 'it is' : 'they are' }} not in the score.
    </p>
    <VerdictBanner :verdict="{ ...view.verdict, headline: rupees(view.verdict.headline) }" :score="view.score" />
    <ScoreRoadmap
      :score="view.score"
      :roadmap="view.roadmap"
      :simulation="view.simulation"
      @open="openInsight"
    />
    <section v-if="view.cards.length" class="portfolio-actions" aria-label="Next">
      <h3>Next</h3>
      <ActionCard
        v-for="card in view.cards"
        :key="card.id"
        :card="card"
        @stocks="openInsight"
        @reviewed="review"
      />
    </section>
    <KeyStats :lines="view.statLines" :money="formatMoney" />
    <GoodBadPanel :good="view.good" :bad="view.bad" @open="openInsight" />
    <GaugeRow :gauges="view.gauges" @open="openFix" />
    <VisualSnapshot :visuals="view.visuals" :money="formatMoney" @open="openInsight" />
    <InsightCards :extras="view.extras" :money="formatMoney" :rupees="rupees" />
    <SyncStrip
      :broker="broker"
      :synced-at="syncedAt"
      :busy="busy"
      @refresh="$emit('refresh')"
      @disconnect="$emit('disconnect')"
    />
    <EvidenceDrawer
      v-model:open="drawerOpen"
      :insight="active"
      :rows="view.rows"
      :money="money"
    />
  </div>
</template>
