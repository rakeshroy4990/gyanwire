<script setup>
import { computed } from 'vue';
import StepCard from './StepCard.vue';
import { BUILD_STAGES, buildStageIndex } from '../../composables/actionPlanSession.js';

const props = defineProps({
  steps: { type: Array, default: () => [] },
  path: { type: String, default: 'open_source' },
  /** While the plan is still composing, steps are not openable. */
  building: { type: Boolean, default: false },
  stageText: { type: String, default: '' },
  /** Server stage key: brief | research | angles | slots */
  stage: { type: String, default: '' },
});

defineEmits(['toggle', 'open']);

const currentIndex = computed(() => {
  const idx = buildStageIndex(props.stage);
  if (idx >= 0) return idx;
  // Skeleton arrived before the first status line — treat as start of pipeline.
  return props.building ? 0 : -1;
});

const pipeline = computed(() => BUILD_STAGES.map((row, index) => {
  let state = 'pending';
  if (currentIndex.value < 0) state = 'pending';
  else if (index < currentIndex.value) state = 'done';
  else if (index === currentIndex.value) state = 'active';
  return { ...row, state, index };
}));

const headline = computed(() => props.stageText || 'Building your plan');
</script>

<template>
  <div class="plan-step-list" :class="{ 'plan-step-list--building': building }">
    <div
      v-if="building"
      class="plan-step-list__build"
      role="status"
      aria-live="polite"
      aria-label="Plan build progress"
    >
      <header class="plan-step-list__build-head">
        <span class="plan-step-list__stage-pulse" aria-hidden="true" />
        <div>
          <p class="plan-step-list__stage-text">{{ headline }}…</p>
          <p class="plan-step-list__stage-hint">Steps stay locked until this finishes</p>
        </div>
      </header>

      <ol class="plan-step-list__pipeline">
        <li
          v-for="row in pipeline"
          :key="row.id"
          class="plan-step-list__pipe"
          :class="`is-${row.state}`"
        >
          <span class="plan-step-list__pipe-mark" aria-hidden="true">
            <template v-if="row.state === 'done'">✓</template>
            <template v-else-if="row.state === 'active'">●</template>
            <template v-else>{{ row.index + 1 }}</template>
          </span>
          <span class="plan-step-list__pipe-label">{{ row.label }}</span>
          <span v-if="row.state === 'active'" class="plan-step-list__pipe-now">In progress</span>
          <span v-else-if="row.state === 'done'" class="plan-step-list__pipe-now">Done</span>
        </li>
      </ol>
    </div>

    <StepCard
      v-for="step in steps"
      :key="step.id"
      :step="step"
      :path="path"
      :interactive="!building"
      @toggle="(id, done) => $emit('toggle', id, done)"
      @open="(id) => $emit('open', id)"
    />
  </div>
</template>
