<script setup>
import { computed, ref } from 'vue';
import { useConcentration } from '../../composables/useConcentration.js';
import SyncStrip from '../portfolio/SyncStrip.vue';
import CandidateCards from './CandidateCards.vue';
import ClusterView from './ClusterView.vue';
import ConcentrationSettings from './ConcentrationSettings.vue';
import ConcentrationTrend from './ConcentrationTrend.vue';
import ExposurePanels from './ExposurePanels.vue';
import GapTable from './GapTable.vue';
import LensTiles from './LensTiles.vue';
import RebalancePlan from './RebalancePlan.vue';
import SectorDrawer from './SectorDrawer.vue';
import SectorMap from './SectorMap.vue';
import StressTable from './StressTable.vue';
import VerdictBanner from './VerdictBanner.vue';
import VerdictCards from './VerdictCards.vue';

const props = defineProps({
  holdings: { type: Array, default: () => [] },
  cash: { default: null },
  publishedSectors: { type: Object, default: () => ({}) },
  broker: { type: String, default: 'Broker' },
  syncedAt: { type: String, default: '' },
  busy: { type: Boolean, default: false },
  newsRoute: { type: String, default: 'research' },
});

defineEmits(['refresh', 'disconnect']);

const holdings = computed(() => props.holdings);
const cash = computed(() => props.cash);
const published = computed(() => props.publishedSectors);
const { view, settings, update, toggleIntent, setTarget } = useConcentration(holdings, cash, published);
const selected = ref('');
const openSector = computed(() => view.value.sectors.find((sector) => sector.id === selected.value) || null);

function choose(id) {
  selected.value = id;
}
</script>

<template>
  <div class="conc">
    <SyncStrip
      :broker="broker"
      :synced-at="syncedAt"
      :busy="busy"
      @refresh="$emit('refresh')"
      @disconnect="$emit('disconnect')"
    />
    <div v-if="busy && !holdings.length" class="portfolio-skeleton" aria-hidden="true">
      <span /><span /><span />
    </div>
    <template v-else>
      <VerdictBanner :view="view" />
      <LensTiles :lenses="view.lenses" />
      <SectorMap :sectors="view.sectors" :intent="settings.intent || {}" @select="choose" />
      <SectorDrawer :sector="openSector" @close="selected = ''" />
      <VerdictCards
        :sectors="view.sectors"
        :intent="settings.intent || {}"
        @toggle="toggleIntent"
        @open="choose"
      />
      <div class="conc-split">
        <ClusterView :clusters="view.clusters" :lens="view.lenses.clusters" />
        <ExposurePanels :exposures="view.exposures" :lens="view.lenses.macroStyle" :groups="view.lenses.groups" />
      </div>
      <GapTable :gaps="view.gaps" />
      <CandidateCards :candidates="view.candidates" :news-route="newsRoute" />
      <StressTable :stress="view.stress" />
      <RebalancePlan :plan="view.rebalance" :targets="settings.targets || {}" @target="setTarget" />
      <ConcentrationTrend :trend="view.trend" :watches="view.watches" :alerts="view.alerts" />
      <ConcentrationSettings
        :settings="settings"
        :log="view.log"
        :not-assessed="view.notAssessed"
        @update="update"
      />
    </template>
  </div>
</template>
