<script setup>
import { computed, onMounted, onUnmounted } from 'vue';
import { confidenceLabel } from '../../../services/portfolio/summaryCopy.js';

const props = defineProps({
  model: { type: Object, required: true },
  pillars: { type: Array, default: () => [] },
});

const emit = defineEmits(['close']);

const confWord = computed(() => {
  const label = confidenceLabel(props.model.confidence);
  return label.replace(' confidence', '');
});

const coverageLine = computed(() => (
  `Confidence: ${confWord.value}. Sector data covers ${props.model.coveragePct}% of your equity.`
));

function onKey(event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKey);
});

function barTone(score) {
  if (score >= 75) return 'is-good';
  if (score >= 50) return 'is-mixed';
  return 'is-caution';
}
</script>

<template>
  <section id="calc-panel" class="hs-calc" aria-label="How is this calculated?">
    <ol v-if="pillars.length" class="hs-calc__list">
      <li v-for="pillar in pillars" :key="pillar.key">
        <div class="hs-calc__row">
          <span>{{ pillar.label }}</span>
          <span class="hs-calc__track" aria-hidden="true">
            <span
              class="hs-calc__bar"
              :class="barTone(pillar.score)"
              :style="{ width: `${Math.max(0, Math.min(100, pillar.score))}%` }"
            />
          </span>
          <span class="hs-calc__num" :class="barTone(pillar.score)">{{ pillar.score }}</span>
        </div>
        <p>{{ pillar.note }} Weight {{ pillar.weight }}.</p>
      </li>
    </ol>
    <p>The health score is the weighted total, rounded. A missing input is left out and the other weights are rescaled.</p>
    <p>{{ coverageLine }}</p>
    <p v-if="model.confidence === 'low'">
      Gap analysis stays paused until more holdings are mapped.
    </p>
    <p>Informational only. Not investment advice.</p>
    <button type="button" class="hs-calc__close" @click="emit('close')">Close</button>
  </section>
</template>

<style scoped>
.hs-calc {
  background: var(--hs-card);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-card);
  padding: 24px 28px;
  font-family: 'DM Sans', sans-serif;
  color: var(--hs-ink-2);
  font-size: 14px;
  line-height: 1.5;
}

.hs-calc__list {
  margin: 0 0 12px;
  padding-left: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hs-calc__row {
  display: grid;
  grid-template-columns: minmax(8rem, 1fr) minmax(4rem, 2fr) auto;
  gap: 8px;
  align-items: center;
  color: var(--hs-ink);
  font-weight: 500;
}

.hs-calc__track {
  display: block;
  height: 8px;
  background: var(--hs-track);
  border-radius: 999px;
  overflow: hidden;
}

.hs-calc__bar {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--hs-amber);
}

.hs-calc__bar.is-good,
.hs-calc__num.is-good {
  background: var(--hs-green);
  color: var(--hs-green);
}

.hs-calc__bar.is-mixed,
.hs-calc__num.is-mixed {
  background: var(--hs-amber);
  color: var(--hs-amber-text);
}

.hs-calc__bar.is-caution,
.hs-calc__num.is-caution {
  background: var(--hs-red-chip-tx);
  color: var(--hs-red-chip-tx);
}

.hs-calc__num {
  font-family: 'Fraunces', serif;
  font-weight: 600;
  min-width: 2ch;
  text-align: right;
}

.hs-calc p {
  margin: 0 0 8px;
}

.hs-calc__close {
  min-height: 44px;
  margin-top: 8px;
  padding: 8px 12px;
  background: transparent;
  border: none;
  color: var(--hs-green);
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
  font-family: 'DM Sans', sans-serif;
}
</style>
