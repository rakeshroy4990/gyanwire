<script setup>
import PublishableDemo from './PublishableDemo.vue';
import PathSwitch from '../actionplan/PathSwitch.vue';
import PlanProgress from '../actionplan/PlanProgress.vue';
import PlanStepList from '../actionplan/PlanStepList.vue';
import { ideaKey } from '../../services/ideaCards.js';

const props = defineProps({
  idea: { type: Object, required: true },
  facts: { type: Array, default: () => [] },
  format: { type: String, default: 'short_vertical' },
  budgetMinutes: { type: Number, default: 240 },
  submitting: { type: Boolean, default: false },
  error: { type: String, default: '' },
  plan: { type: Object, default: null },
  planError: { type: String, default: '' },
  buildStopped: { type: Boolean, default: false },
  path: { type: String, default: 'open_source' },
  pathTotals: { type: Object, default: null },
  progress: { type: Object, default: () => ({}) },
  steps: { type: Array, default: () => [] },
  building: { type: Boolean, default: false },
  stageText: { type: String, default: '' },
  stage: { type: String, default: '' },
});

const emit = defineEmits([
  'update:format',
  'update:budget',
  'build',
  'update:path',
  'toggle',
  'open-step',
]);

const panelId = `idea-panel-${ideaKey(props.idea)}`;
</script>

<template>
  <div :id="panelId" class="idea-expand">
    <PublishableDemo
      :idea="idea"
      :facts="facts"
      :format="format"
      :budget-minutes="budgetMinutes"
      :submitting="submitting"
      :error="error"
      @update:format="emit('update:format', $event)"
      @update:budget-minutes="emit('update:budget', $event)"
      @build="emit('build')"
    />

    <p v-if="planError && !error" class="form-error" role="alert">{{ planError }}</p>
    <p v-if="buildStopped || plan?.buildStatus === 'failed'" class="action-plan-page__stage">
      This build stopped. The story stays here. Try Build plan again.
    </p>

    <template v-if="plan">
      <PathSwitch :model-value="path" @update:model-value="emit('update:path', $event)" />
      <PlanProgress :progress="progress" :path-totals="pathTotals" />
      <PlanStepList
        :steps="steps"
        :path="path"
        :building="building"
        :stage-text="stageText"
        :stage="stage"
        @toggle="(stepKey, done) => emit('toggle', stepKey, done)"
        @open="(stepKey) => emit('open-step', stepKey)"
      />
    </template>
  </div>
</template>
