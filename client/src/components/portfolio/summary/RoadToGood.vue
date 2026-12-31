<script setup>
import { computed, onMounted, ref } from 'vue';

const props = defineProps({
  model: { type: Object, required: true },
});

const mounted = ref(false);
onMounted(() => {
  mounted.value = true;
});

const score = computed(() => Math.max(0, Math.min(100, Number(props.model.score) || 0)));
const goodThreshold = computed(() => Number(props.model.goodThreshold) || 75);
const pointsToGood = computed(() => Math.max(0, Number(props.model.pointsToGood) || 0));
const reached = computed(() => pointsToGood.value === 0);
const fillWidth = computed(() => (mounted.value ? `${score.value}%` : '0%'));
const fillColor = computed(() => (reached.value ? 'var(--hs-green)' : 'var(--hs-amber)'));
const hideGoodLabel = computed(() => Math.abs(goodThreshold.value - score.value) < 12);
const deepLosersCount = computed(() => Number(props.model.deepLosersCount) || 0);
</script>

<template>
  <section class="hs-road" aria-label="Road to Good">
    <div class="hs-road__row">
      <h2>Road to “Good”</h2>
      <span v-if="reached" class="hs-road__points">You've reached Good</span>
      <span v-else class="hs-road__points"><strong>{{ pointsToGood }} points</strong> to go</span>
    </div>

    <div class="hs-road__track" aria-hidden="true">
      <div class="hs-road__fill" :style="{ width: fillWidth, background: fillColor }" />
      <div class="hs-road__marker" :style="{ left: `${goodThreshold}%` }" />
    </div>

    <div class="hs-road__labels" aria-hidden="true">
      <span class="hs-road__lab hs-road__lab--0">0</span>
      <span
        class="hs-road__lab hs-road__lab--you"
        :style="{ left: `${score}%` }"
      >You: {{ score }}</span>
      <span
        v-if="!hideGoodLabel"
        class="hs-road__lab hs-road__lab--good"
        :style="{ left: `${goodThreshold}%` }"
      >Good: {{ goodThreshold }}</span>
      <span class="hs-road__lab hs-road__lab--100">100</span>
    </div>

    <p v-if="deepLosersCount > 0" class="hs-road__note">
      {{ deepLosersCount }} holdings have large unrealized losses. Review their company evidence; recovery is not guaranteed.
    </p>
  </section>
</template>

<style scoped>
.hs-road {
  background: var(--hs-card);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-card);
  padding: 28px 32px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-family: 'DM Sans', sans-serif;
  color: var(--hs-ink);
}

.hs-road__row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
}

.hs-road h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: var(--hs-ink);
}

.hs-road__points {
  font-size: 15px;
  color: var(--hs-ink-2);
}

.hs-road__track {
  position: relative;
  height: 14px;
  background: var(--hs-track);
  border-radius: 999px;
}

.hs-road__fill {
  position: absolute;
  left: 0;
  top: 0;
  height: 14px;
  border-radius: 999px;
}

.hs-road__marker {
  position: absolute;
  top: -5px;
  height: 24px;
  width: 3px;
  background: var(--hs-green);
  transform: translateX(-50%);
}

.hs-road__labels {
  position: relative;
  height: 20px;
  font-size: 13px;
  color: var(--hs-ink-3);
}

.hs-road__lab {
  position: absolute;
  white-space: nowrap;
}

.hs-road__lab--0 {
  left: 0;
}

.hs-road__lab--100 {
  right: 0;
}

.hs-road__lab--you {
  transform: translateX(-50%);
  font-weight: 700;
  color: var(--hs-ink);
}

.hs-road__lab--good {
  transform: translateX(-50%);
  font-weight: 700;
  color: var(--hs-green);
}

.hs-road__note {
  margin: 0;
  font-size: 14px;
  color: var(--hs-ink-3);
}

@media (prefers-reduced-motion: no-preference) {
  .hs-road__fill {
    transition: width 600ms ease;
  }
}

@media (max-width: 640px) {
  .hs-road {
    padding: 20px 16px;
  }
}
</style>
