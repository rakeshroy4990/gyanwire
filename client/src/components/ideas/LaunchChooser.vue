<script setup>
import { computed, ref, watch } from 'vue';
import { ArrowRight, Lock, Sparkles } from '@lucide/vue';
import BuildStages from './BuildStages.vue';
import {
  BUSINESS_TRACKS,
  DISTRIBUTION_FORMATS,
  SPRINT_HOURS,
  inferTrackFromAngle,
} from '../../utils/businessTracks.js';
import { ideaKey } from '../../services/ideaCards.js';

const props = defineProps({
  idea: { type: Object, required: true },
  format: { type: String, default: '' },
  budgetMinutes: { type: Number, default: 1200 },
  submitting: { type: Boolean, default: false },
  building: { type: Boolean, default: false },
  stage: { type: String, default: '' },
  error: { type: String, default: '' },
  stopped: { type: Boolean, default: false },
  limitReached: { type: Boolean, default: false },
});

const emit = defineEmits(['update:format', 'update:budget', 'build', 'limit']);

const panelId = `launch-${ideaKey(props.idea)}`;
const recommendedTrack = computed(() => inferTrackFromAngle(props.idea?.angleType));
const selectedTrack = ref(props.format || recommendedTrack.value);
const selectedHours = ref(Math.round((props.budgetMinutes || 1200) / 60) || 20);
const includeDistribution = ref(false);
const distributionFormat = ref('linkedin_post');

watch(() => props.format, (val) => {
  if (val && BUSINESS_TRACKS.some((t) => t.id === val)) {
    selectedTrack.value = val;
  }
});

function pickTrack(id) {
  selectedTrack.value = id;
  emit('update:format', id);
}

function pickHours(hours) {
  selectedHours.value = hours;
  emit('update:budget', hours * 60);
}

function onBuild() {
  if (props.limitReached) {
    emit('limit');
    return;
  }
  emit('build', {
    track: selectedTrack.value,
    budgetHours: selectedHours.value,
    includeDistribution: includeDistribution.value,
    distributionFormat: distributionFormat.value,
  });
}
</script>

<template>
  <section :id="panelId" class="launch" aria-label="Build your 7-day launch plan">
    <div v-if="submitting || building" class="launch__building">
      <p class="launch__h">Building your 7-day business launch plan</p>
      <p class="launch__sub">Mapping validation scripts, OSS starters, landing page spec, pricing, and Day 1–7 dependencies.</p>
      <BuildStages :stage="stage" />
    </div>

    <template v-else>
      <p class="launch__h">Build 7-Day Launch Plan</p>
      <p class="launch__sub">Carries your exact buyer, price point, OSS repos, and validation gate into an interactive Week-1 blueprint.</p>

      <div class="launch__setup">
        <fieldset class="launch__group">
          <legend class="industry-label">1. Launch track</legend>
          <div class="topics">
            <button
              v-for="opt in BUSINESS_TRACKS"
              :key="opt.id"
              type="button"
              class="category"
              :class="{ 'is-active': selectedTrack === opt.id }"
              :aria-pressed="selectedTrack === opt.id"
              :title="opt.hint"
              @click="pickTrack(opt.id)"
            >
              <Sparkles v-if="opt.id === recommendedTrack" class="ui-icon" aria-hidden="true" />
              {{ opt.label }}
            </button>
          </div>
        </fieldset>

        <fieldset class="launch__group">
          <legend class="industry-label">2. Week-1 sprint time</legend>
          <div class="topics">
            <button
              v-for="opt in SPRINT_HOURS"
              :key="opt.value"
              type="button"
              class="category"
              :class="{ 'is-active': selectedHours === opt.value }"
              :aria-pressed="selectedHours === opt.value"
              @click="pickHours(opt.value)"
            >{{ opt.label }}</button>
          </div>
        </fieldset>

        <label class="launch__dist-toggle">
          <input v-model="includeDistribution" type="checkbox" />
          <span>Include Day 6–7 distribution post / video step</span>
        </label>

        <div v-if="includeDistribution" class="topics launch__dist-formats">
          <button
            v-for="opt in DISTRIBUTION_FORMATS"
            :key="opt.id"
            type="button"
            class="category"
            :class="{ 'is-active': distributionFormat === opt.id }"
            :aria-pressed="distributionFormat === opt.id"
            @click="distributionFormat = opt.id"
          >{{ opt.label }}</button>
        </div>

        <p v-if="stopped" class="form-error" role="alert">That build stopped. Try again.</p>
        <p v-else-if="error" class="form-error" role="alert">{{ error }}</p>

        <button type="button" class="btn btn--primary launch__go" @click="onBuild">
          <component :is="limitReached ? Lock : ArrowRight" class="ui-icon" aria-hidden="true" />
          Build 7-Day Launch Plan
        </button>
      </div>
    </template>
  </section>
</template>
