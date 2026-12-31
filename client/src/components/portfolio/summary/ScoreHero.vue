<script setup>
import { computed, ref } from 'vue';
import { buildHeadline, buildSupport, confidenceLabel } from '../../../services/portfolio/summaryCopy.js';
import ScoreRing from './ScoreRing.vue';

const props = defineProps({
  model: { type: Object, required: true },
  calcOpen: { type: Boolean, default: false },
});

const emit = defineEmits(['toggle-calc']);
const calcButton = ref(null);

const headline = computed(() => buildHeadline(props.model));
const support = computed(() => buildSupport(props.model));
const confidenceText = computed(() => confidenceLabel(props.model.confidence));

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollToNextSteps() {
  const el = document.getElementById('next-steps');
  if (!el) return;
  el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

function focusCalcButton() {
  calcButton.value?.focus?.();
}

defineExpose({ focusCalcButton });
</script>

<template>
  <section class="hs-hero" aria-label="Health score">
    <ScoreRing :score="model.score" :good-threshold="model.goodThreshold" />
    <div class="hs-hero__body">
      <div class="hs-hero__chips">
        <span class="hs-chip hs-chip--risk">{{ model.riskLabel }}</span>
        <span class="hs-chip hs-chip--confidence">{{ confidenceText }}</span>
      </div>
      <h2>{{ headline }}</h2>
      <p class="hs-hero__support">{{ support }}</p>
      <p class="hs-hero__support">This score measures portfolio structure, not the quality of each company.</p>
      <div class="hs-hero__actions">
        <button type="button" class="hs-btn hs-btn--primary" @click="scrollToNextSteps">
          See review steps
        </button>
        <button
          ref="calcButton"
          type="button"
          class="hs-btn hs-btn--secondary"
          :aria-expanded="calcOpen"
          aria-controls="calc-panel"
          @click="emit('toggle-calc')"
        >
          How is this calculated?
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hs-hero {
  background: var(--hs-card);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-card);
  padding: 32px;
  display: flex;
  gap: 40px;
  align-items: center;
  flex-wrap: wrap;
  font-family: 'DM Sans', sans-serif;
  color: var(--hs-ink);
}

.hs-hero__body {
  flex: 1;
  min-width: min(300px, 100%);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hs-hero__chips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.hs-chip {
  font-size: 13px;
  font-weight: 700;
  padding: 6px 12px;
  border-radius: 999px;
}

.hs-chip--risk {
  background: var(--hs-red-chip-bg);
  color: var(--hs-red-chip-tx);
}

.hs-chip--confidence {
  background: var(--hs-amber-chip-bg);
  color: var(--hs-amber-chip-tx);
}

.hs-hero h2 {
  margin: 0;
  font-size: 30px;
  line-height: 1.2;
  font-weight: 700;
  color: var(--hs-ink);
}

.hs-hero__support {
  margin: 0;
  font-size: 17px;
  line-height: 1.5;
  color: var(--hs-ink-2);
}

.hs-hero__actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 6px;
}

.hs-btn {
  min-height: 48px;
  border-radius: var(--hs-radius-btn);
  font-family: 'DM Sans', sans-serif;
  font-weight: 700;
  font-size: 16px;
  padding: 14px 22px;
  cursor: pointer;
}

.hs-btn--primary {
  background: var(--hs-green);
  color: var(--hs-card);
  border: none;
}

.hs-btn--secondary {
  background: transparent;
  color: var(--hs-green);
  border: 1.5px solid var(--hs-green);
}

@media (max-width: 640px) {
  .hs-hero {
    padding: 20px;
    flex-direction: column;
    align-items: stretch;
    gap: 16px;
  }

  .hs-hero__body {
    min-width: 0;
    width: 100%;
    flex: none;
  }

  .hs-hero h2 {
    font-size: 24px;
  }

  .hs-hero__actions {
    width: 100%;
  }

  .hs-btn {
    width: 100%;
  }
}
</style>
