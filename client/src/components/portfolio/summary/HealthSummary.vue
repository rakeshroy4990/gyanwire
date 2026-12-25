<script setup>
import { nextTick, ref } from 'vue';
import CalcPanel from './CalcPanel.vue';
import NextSteps from './NextSteps.vue';
import RoadToGood from './RoadToGood.vue';
import ScoreHero from './ScoreHero.vue';
import SubScoreCard from './SubScoreCard.vue';
import SummaryHeader from './SummaryHeader.vue';

defineProps({
  model: { type: Object, required: true },
  pillars: { type: Array, default: () => [] },
  showSteps: { type: Boolean, default: true },
});

const calcOpen = ref(false);
const heroRef = ref(null);

function toggleCalc() {
  calcOpen.value = !calcOpen.value;
}

async function closeCalc() {
  calcOpen.value = false;
  await nextTick();
  heroRef.value?.focusCalcButton?.();
}
</script>

<template>
  <div class="health-summary">
    <SummaryHeader />
    <ScoreHero
      ref="heroRef"
      :model="model"
      :calc-open="calcOpen"
      @toggle-calc="toggleCalc"
    />
    <CalcPanel
      v-if="calcOpen"
      :model="model"
      :pillars="pillars"
      @close="closeCalc"
    />
    <RoadToGood :model="model" />
    <div class="health-summary__subscores">
      <SubScoreCard
        v-for="sub in model.subScores"
        :key="sub.key"
        :sub="sub"
        :over-cap-holdings="model.overCapHoldings"
        :cap-pct="model.capPct"
      />
    </div>
    <NextSteps v-if="showSteps" :model="model" />
  </div>
</template>

<style scoped>
.health-summary {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  margin: 0 auto;
  padding: 40px 32px;
  background: var(--hs-bg);
  display: flex;
  flex-direction: column;
  gap: 24px;
  color: var(--hs-ink);
  font-family: 'DM Sans', sans-serif;
}

.health-summary__subscores {
  display: flex;
  gap: 24px;
  flex-wrap: wrap;
}

@media (max-width: 640px) {
  .health-summary {
    padding: 20px 16px;
  }
}
</style>
