<script setup>
import { computed, ref } from 'vue';
import { simulateSelection } from '../../services/portfolio/roadmap.js';
import ConfidenceBadge from './ConfidenceBadge.vue';

const props = defineProps({
  score: { type: Object, default: null },
  roadmap: { type: Object, default: null },
  simulation: { type: Object, default: null },
});

const emit = defineEmits(['open']);
const picked = ref([]);

const live = computed(() => {
  if (!picked.value.length || !props.simulation) return props.score;
  return simulateSelection(props.simulation, picked.value, {
    news: props.simulation.news || [],
    watchlist: props.simulation.watchlist || [],
  }) || props.score;
});

const rungs = computed(() => (props.roadmap?.rungs || []).filter((rung) => rung.target >= 70 || rung.steps.length));

function toggle(id) {
  picked.value = picked.value.includes(id)
    ? picked.value.filter((item) => item !== id)
    : [...picked.value, id];
}

function tone(score) {
  if (score >= 75) return 'is-good';
  if (score >= 50) return 'is-mixed';
  return 'is-caution';
}
</script>

<template>
  <section v-if="roadmap && score" class="portfolio-roadmap" aria-label="Score roadmap">
    <header class="portfolio-roadmap__head">
      <p>Health <strong :class="tone(live?.total)">{{ live?.total }}</strong></p>
      <ConfidenceBadge :confidence="score.confidence" />
    </header>

    <div v-if="score.confidence?.level === 'Low' && roadmap.dataSteps.length" class="portfolio-roadmap__data">
      <h3>Confidence {{ score.confidence.level }}: {{ score.confidence.reason }}</h3>
      <p v-for="step in roadmap.dataSteps" :key="step.id">{{ step.text }}</p>
    </div>

    <ol class="portfolio-ladder">
      <li class="is-now">
        <span>Now</span>
        <strong>{{ score.total }}</strong>
      </li>
      <li
        v-for="rung in rungs"
        :key="rung.target"
        :class="{ 'is-muted': !rung.reachable }"
      >
        <details>
          <summary>
            <span>{{ rung.target }}<template v-if="rung.target === 75"> · Good</template></span>
            <span>{{ rung.reachable ? 'Reachable' : 'Not yet' }}</span>
          </summary>
          <ol v-if="rung.steps.length">
            <li v-for="step in rung.steps" :key="step.id">
              <label>
                <input
                  type="checkbox"
                  :checked="picked.includes(step.id)"
                  @change="toggle(step.id)"
                >
                <span>{{ step.text }}</span>
              </label>
              <p>
                +{{ step.deltaPoints }} pts
                · {{ step.effort }} effort
                <template v-if="step.symbols.length"> · {{ step.symbols.join(', ') }}</template>
              </p>
              <button type="button" @click="emit('open', step)">See stocks</button>
            </li>
          </ol>
          <p v-else class="portfolio-quiet">Cleared by an earlier step, or nothing in this book reaches it yet.</p>
        </details>
      </li>
    </ol>
    <p v-if="roadmap.ceilingNote">{{ roadmap.ceilingNote }}</p>

    <div v-if="live?.pillars?.length" class="portfolio-score" aria-live="polite">
      <div v-for="pillar in live.pillars" :key="pillar.key" class="portfolio-score__row">
        <span>{{ pillar.label }}</span>
        <span class="portfolio-score__track" aria-hidden="true">
          <span :class="tone(pillar.score)" :style="{ width: `${Math.max(0, Math.min(100, pillar.score))}%` }" />
        </span>
        <span class="portfolio-score__num" :class="tone(pillar.score)">{{ pillar.score }}</span>
      </div>
    </div>

    <section v-if="roadmap.watch.length" aria-label="Watch">
      <h3>Watch</h3>
      <p v-for="step in roadmap.watch" :key="step.id">
        If these recover above −25%, {{ step.deltaPoints >= 0 ? '+' : '' }}{{ step.deltaPoints }} pts.
        {{ step.symbols.join(', ') }}.
      </p>
    </section>

    <footer>
      <p v-for="line in roadmap.assumptions" :key="line" class="portfolio-quiet">{{ line }}</p>
    </footer>
  </section>
</template>
