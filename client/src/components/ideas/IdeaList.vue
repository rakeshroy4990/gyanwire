<script setup>
import IdeaWorkCard from './IdeaWorkCard.vue';
import IdeaExpand from './IdeaExpand.vue';
import { ideaKey } from '../../services/ideaCards.js';

defineProps({
  ideas: { type: Array, default: () => [] },
  selectedKey: { type: String, default: '' },
  ratingId: { type: String, default: '' },
  savingId: { type: String, default: '' },
  savedIds: { type: Array, default: () => [] },
  savedNote: { type: Function, default: () => '' },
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
  'use',
  'not-useful',
  'save',
  'update:format',
  'update:budget',
  'build',
  'update:path',
  'toggle',
  'open-step',
]);
</script>

<template>
  <ul class="idea-options idea-work-list">
    <li v-for="(idea, index) in ideas" :key="ideaKey(idea) || index">
      <IdeaWorkCard
        :idea="idea"
        :best="index === 0"
        :open="selectedKey === ideaKey(idea)"
        :dimmed="Boolean(selectedKey) && selectedKey !== ideaKey(idea)"
        :rating="ratingId === idea.id"
        :saving="savingId === idea.id"
        :saved="savedIds.includes(idea.id)"
        :saved-note="savedNote(idea)"
        @use="emit('use', $event)"
        @not-useful="emit('not-useful', $event)"
        @save="emit('save', $event)"
      />
      <IdeaExpand
        v-if="selectedKey && selectedKey === ideaKey(idea)"
        :idea="idea"
        :facts="facts"
        :format="format"
        :budget-minutes="budgetMinutes"
        :submitting="submitting"
        :error="error"
        :plan="plan"
        :plan-error="planError"
        :build-stopped="buildStopped"
        :path="path"
        :path-totals="pathTotals"
        :progress="progress"
        :steps="steps"
        :building="building"
        :stage-text="stageText"
        :stage="stage"
        @update:format="emit('update:format', $event)"
        @update:budget="emit('update:budget', $event)"
        @build="emit('build')"
        @update:path="emit('update:path', $event)"
        @toggle="(stepKey, done) => emit('toggle', stepKey, done)"
        @open-step="emit('open-step', $event)"
      />
    </li>
  </ul>
</template>
