<script setup>
import { ref } from 'vue';
import { ArrowRight, Briefcase, Clapperboard, Lock } from '@lucide/vue';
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

const path = ref('content');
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
      <p class="launch__h">How do you want to start?</p>
      <div class="launch__paths" role="radiogroup" aria-label="Plan type">
        <button
          type="button"
          role="radio"
          class="launch__path"
          :class="{ 'is-on': path === 'content' }"
          :aria-checked="path === 'content'"
          @click="path = 'content'"
        >
          <Clapperboard class="ui-icon" aria-hidden="true" />
          <span class="launch__path-title">Launch with content</span>
          <span class="launch__path-text">A post or video about this story that brings your first buyers. Step-by-step, with tools.</span>
        </button>
        <button
          type="button"
          role="radio"
          class="launch__path"
          :class="{ 'is-on': path === 'business' }"
          :aria-checked="path === 'business'"
          @click="path = 'business'"
        >
          <Briefcase class="ui-icon" aria-hidden="true" />
          <span class="launch__path-title">Build the business plan</span>
          <span class="launch__path-text">Week-by-week plan for the business itself: customers, pricing, first sale.</span>
        </button>
      </div>

      <div v-if="path === 'content'" class="launch__setup">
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
          Build plan
        </button>
      </div>

      <div v-else class="launch__setup">
        <p class="launch__sub">Opens the weekly planner with this idea filled in. You set your hours and budget there.</p>
        <RouterLink
          v-if="idea.id"
          class="btn btn--primary launch__go"
          :to="{ name: 'plan', query: { ideaId: idea.id } }"
        >
          <ArrowRight class="ui-icon" aria-hidden="true" /> Open the business planner
        </RouterLink>
        <p v-else class="launch__sub">Save this idea first so the planner can load it.</p>
      </div>
    </template>
  </section>
</template>
