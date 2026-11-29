<script setup>
import { ArrowRight, Lock } from '@lucide/vue';
import BuildStages from './BuildStages.vue';
import { DEMO_BUDGETS, DEMO_FORMATS } from '../../utils/publishableDemo.js';
import { ideaKey } from '../../services/ideaCards.js';

const props = defineProps({
  idea: { type: Object, required: true },
  format: { type: String, default: 'short_vertical' },
  budgetMinutes: { type: Number, default: 240 },
  submitting: { type: Boolean, default: false },
  building: { type: Boolean, default: false },
  stage: { type: String, default: '' },
  error: { type: String, default: '' },
  stopped: { type: Boolean, default: false },
  limitReached: { type: Boolean, default: false },
});

const emit = defineEmits(['update:format', 'update:budget', 'build', 'limit']);

const panelId = `launch-${ideaKey(props.idea)}`;

function onBuild() {
  emit(props.limitReached ? 'limit' : 'build');
}
</script>

<template>
  <section :id="panelId" class="launch" aria-label="How do you want to start?">
    <div v-if="submitting || building" class="launch__building">
      <p class="launch__h">Building your plan</p>
      <p class="launch__sub">Takes about a minute. The board opens when the steps are ready.</p>
      <BuildStages :stage="stage" />
    </div>

    <template v-else>
      <p class="launch__h">Make the first-week plan</p>
      <p class="launch__sub">A short post or video that brings the first buyers. Step by step, with tools.</p>

      <div class="launch__setup">
        <fieldset class="launch__group">
          <legend class="industry-label">Format</legend>
          <div class="topics">
            <button
              v-for="opt in DEMO_FORMATS"
              :key="opt.id"
              type="button"
              class="category"
              :class="{ 'is-active': format === opt.id }"
              :aria-pressed="format === opt.id"
              @click="emit('update:format', opt.id)"
            >{{ opt.label }}</button>
          </div>
        </fieldset>
        <fieldset class="launch__group">
          <legend class="industry-label">Time you have</legend>
          <div class="topics">
            <button
              v-for="opt in DEMO_BUDGETS"
              :key="opt.value"
              type="button"
              class="category"
              :class="{ 'is-active': budgetMinutes === opt.value }"
              :aria-pressed="budgetMinutes === opt.value"
              @click="emit('update:budget', Number(opt.value))"
            >{{ opt.label }}</button>
          </div>
        </fieldset>
        <p v-if="stopped" class="form-error" role="alert">That build stopped. Try again; we search related articles when the page is blocked.</p>
        <p v-else-if="error" class="form-error" role="alert">{{ error }}</p>
        <button type="button" class="btn btn--primary launch__go" @click="onBuild">
          <component :is="limitReached ? Lock : ArrowRight" class="ui-icon" aria-hidden="true" />
          Make the first-week plan
        </button>
        <RouterLink
          v-if="idea.id"
          class="result__textbtn"
          :to="{ name: 'plan', query: { ideaId: idea.id } }"
        >
          Weekly planner
        </RouterLink>
        <p v-else class="launch__sub">Save this idea first if you want the weekly planner.</p>
      </div>
    </template>
  </section>
</template>
