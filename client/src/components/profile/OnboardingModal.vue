<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import AppDialog from '../ui/AppDialog.vue';
import { useAuth } from '../../composables/useAuth.js';
import { useProfile } from '../../composables/useProfile.js';
import { useUiStore } from '../../stores/ui.store.js';
import { useIndustryNames } from '../../composables/useIndustryNames.js';
import { toast } from 'vue-sonner';

const DONE_KEY = 'gw-onboarded';
const FALLBACK_INDUSTRIES = ['AI', 'Education', 'IT', 'Medical', 'Share Market', 'Real Estate', 'Social Media', 'Gaming', 'Space'];
const GOALS = [
  { value: 'first_income', label: 'First income' },
  { value: 'side_income', label: 'Side income' },
  { value: 'start_business', label: 'Start a business' },
  { value: 'switch_job', label: 'Switch job' },
  { value: 'learn', label: 'Learn' },
];
const HOURS = [5, 10, 20, 40];
const STARTER = {
  persona: 'working',
  capitalBand: '0',
  incomeBand: '0',
  investPct: 10,
  languages: ['en'],
  assets: [],
  constraints: [],
  riskAppetite: 'low',
};

const ui = useUiStore();
const { onboardingDue } = storeToRefs(ui);
const { isAuthenticated, userId } = useAuth();
const { load, save, saving, error } = useProfile();

const open = ref(false);
const existing = ref({});
const { names: industries } = useIndustryNames({ fallback: FALLBACK_INDUSTRIES, limit: 12 });
const form = reactive({ industry: 'AI', goal90d: 'side_income', hoursPerWeek: 10 });

const doneKey = computed(() => `${DONE_KEY}:${userId.value || ''}`);

function alreadyDone() {
  try {
    return localStorage.getItem(doneKey.value) === '1';
  } catch {
    return false;
  }
}

function markDone() {
  try {
    localStorage.setItem(doneKey.value, '1');
  } catch {
    // Shows again next sign-in when storage is blocked.
  }
}

async function prepare() {
  try {
    existing.value = (await load()) || {};
  } catch {
    existing.value = {};
  }
  const p = existing.value;
  if (Array.isArray(p.industries) && p.industries[0]) form.industry = p.industries[0];
  if (p.goal90d) form.goal90d = p.goal90d;
  if (p.hoursPerWeek) form.hoursPerWeek = Number(p.hoursPerWeek);
}

async function maybeOpen({ force = false } = {}) {
  if (!isAuthenticated.value || alreadyDone()) return;
  await prepare();
  if (force || !existing.value?.consentAt) open.value = true;
}

watch(onboardingDue, (due) => {
  if (due) maybeOpen({ force: true });
});

watch(isAuthenticated, (signedIn, wasSignedIn) => {
  if (signedIn && !wasSignedIn && !onboardingDue.value) maybeOpen();
});

watch(open, (isOpen) => {
  if (!isOpen) {
    markDone();
    ui.finishOnboarding();
  }
});

async function submit() {
  const p = existing.value || {};
  const rest = Array.isArray(p.industries) ? p.industries.filter((name) => name !== form.industry) : [];
  try {
    await save({
      ...STARTER,
      ...p,
      consent: true,
      goal90d: form.goal90d,
      hoursPerWeek: form.hoursPerWeek,
      industries: [form.industry, ...rest].slice(0, 5),
    });
    toast.success('Saved. Your next ideas will fit your time and goal.');
    open.value = false;
  } catch {
    // error shows inline
  }
}
</script>

<template>
  <AppDialog
    v-model:open="open"
    title="Make your ideas fit you"
    description="Three quick taps. You can change these any time in your profile."
  >
    <form class="onboard" @submit.prevent="submit">
      <fieldset class="onboard__q">
        <legend class="industry-label">Which industry do you know best?</legend>
        <div class="topics">
          <button
            v-for="name in industries"
            :key="name"
            type="button"
            class="category"
            :class="{ 'is-active': form.industry === name }"
            :aria-pressed="form.industry === name"
            @click="form.industry = name"
          >{{ name }}</button>
        </div>
      </fieldset>

      <fieldset class="onboard__q">
        <legend class="industry-label">What do you want in 90 days?</legend>
        <div class="topics">
          <button
            v-for="goal in GOALS"
            :key="goal.value"
            type="button"
            class="category"
            :class="{ 'is-active': form.goal90d === goal.value }"
            :aria-pressed="form.goal90d === goal.value"
            @click="form.goal90d = goal.value"
          >{{ goal.label }}</button>
        </div>
      </fieldset>

      <fieldset class="onboard__q">
        <legend class="industry-label">Hours you can give each week</legend>
        <div class="topics">
          <button
            v-for="hours in HOURS"
            :key="hours"
            type="button"
            class="category"
            :class="{ 'is-active': form.hoursPerWeek === hours }"
            :aria-pressed="form.hoursPerWeek === hours"
            @click="form.hoursPerWeek = hours"
          >{{ hours === 40 ? '40+' : hours }} h</button>
        </div>
      </fieldset>

      <p v-if="error" class="form-error" role="alert">{{ error }}</p>

      <div class="onboard__actions">
        <button type="button" class="btn btn--ghost" @click="open = false">Skip for now</button>
        <button type="submit" class="btn btn--primary" :disabled="saving">Save</button>
      </div>
    </form>
  </AppDialog>
</template>
