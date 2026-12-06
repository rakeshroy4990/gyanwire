<script setup>
import { computed, ref } from 'vue';

const riskOpen = ref(false);

const props = defineProps({
  verdict: { type: Object, required: true },
  score: { type: Object, default: null },
});

const toneLabel = { good: 'Good', mixed: 'Mixed', caution: 'Caution' };
const tone = computed(() => toneLabel[props.verdict.tone] || 'Mixed');

function chipTone(chip) {
  const text = String(chip || '').toLowerCase();
  if (text.includes('high risk')) return 'is-caution';
  if (text.includes('moderate')) return 'is-mixed';
  if (text.includes('low risk')) return 'is-good';
  if (text.startsWith('health')) {
    const score = Number(text.replace(/[^\d.]/g, ''));
    if (score >= 75) return 'is-good';
    if (score >= 50) return 'is-mixed';
    return 'is-caution';
  }
  return '';
}

function barTone(score) {
  if (score >= 75) return 'is-good';
  if (score >= 50) return 'is-mixed';
  return 'is-caution';
}
</script>

<template>
  <header class="portfolio-verdict" :class="`is-${verdict.tone}`">
    <p class="portfolio-tone" :class="`portfolio-tone--${verdict.tone}`">{{ tone }}</p>
    <h3>{{ verdict.headline }}</h3>
    <ul v-if="verdict.chips.length" class="portfolio-chips" aria-label="Book markers">
      <li v-for="chip in verdict.chips" :key="chip" :class="chipTone(chip)">
        <button v-if="String(chip).toLowerCase().includes('risk')" type="button" @click="riskOpen = !riskOpen" :aria-expanded="riskOpen">
          {{ chip }}
        </button>
        <template v-else>{{ chip }}</template>
      </li>
    </ul>
    <p v-if="riskOpen && verdict.riskBasis" class="portfolio-quiet">{{ verdict.riskBasis }}</p>
    <p class="disclaimer">Informational only. Not investment advice.</p>
    <details v-if="score?.pillars?.length" class="portfolio-score">
      <summary>How is this calculated?</summary>
      <ol>
        <li v-for="pillar in score.pillars" :key="pillar.key">
          <div class="portfolio-score__row">
            <span>{{ pillar.label }}</span>
            <span class="portfolio-score__track" aria-hidden="true">
              <span :class="barTone(pillar.score)" :style="{ width: `${Math.max(0, Math.min(100, pillar.score))}%` }" />
            </span>
            <span class="portfolio-score__num" :class="barTone(pillar.score)">{{ pillar.score }}</span>
          </div>
          <p>{{ pillar.note }} Weight {{ pillar.weight }}.</p>
        </li>
      </ol>
      <p>The health score is the weighted total, rounded. A missing input is left out and the other weights are rescaled.</p>
    </details>
  </header>
</template>
