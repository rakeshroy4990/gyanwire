<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useIdeas } from '../composables/useIdeas.js';
import { useInlinePlan } from '../composables/useInlinePlan.js';
import { useProfile } from '../composables/useProfile.js';
import { rememberIdeaSource, resolveIdeaSource } from '../services/ideaSource.js';
import { ideaKey, isPipelineIdea } from '../services/ideaCards.js';
import { rateIdea } from '../services/newsIdeas.service.js';
import { formatLabel } from '../utils/publishableDemo.js';
import { storyFacts } from '../utils/storyFacts.js';
import { loadWork, nextStepTitle, rememberWork } from '../utils/ideaDemoMemory.js';
import PageSkeleton from '../components/ui/PageSkeleton.vue';
import StoryFacts from '../components/ideas/StoryFacts.vue';
import IdeaList from '../components/ideas/IdeaList.vue';
import NoOpportunity from '../components/ideas/NoOpportunity.vue';

const route = useRoute();
const router = useRouter();
const {
  runFromNews,
  ideas,
  loading,
  error,
  limitReached,
  gate,
  pipeline,
  emptyReason,
  stageLabel,
  savingId,
  savedIds,
  save: saveIdeaCard,
} = useIdeas();

const {
  format,
  budgetMinutes,
  selectedKey,
  buildError,
  building,
  select,
  build,
  openStep,
  resetSelection,
  plan,
  planError,
  buildStopped,
  stageText,
  activeStage,
  isBuilding,
  isReady,
  path,
  setPath,
  pathTotals,
  progress,
  toggleStep,
  timingPrompt,
  timingMinutes,
  timingSaving,
  submitTiming,
  dismissTiming,
} = useInlinePlan();

const hidden = ref([]);
const ratingId = ref('');
const savedWork = ref(null);

const scoringLabel = computed(() => stageLabel.value || 'Scoring ideas');
const { load, save: saveProfile, saving } = useProfile();
const refineOpen = ref(false);
const refineError = ref('');
const source = ref(null);
const sourceMissing = ref(false);
const form = reactive({
  consent: true,
  persona: 'working',
  goal90d: 'learn',
  incomeBand: '0',
  capitalBand: '0',
  investPct: 10,
  hoursPerWeek: 10,
  industries: [],
  languages: ['en'],
});

const newsUrl = computed(() => source.value?.url || '');
const newsTitle = computed(() => source.value?.title || '');
const newsDescription = computed(() => source.value?.description || '');
const industry = computed(() => source.value?.industry || '');
const expectedCount = computed(() => {
  const fromSource = Number(source.value?.ideaCount);
  if (Number.isFinite(fromSource) && fromSource > 0) return Math.min(8, Math.round(fromSource));
  const n = Number(route.query.ideaCount);
  return Number.isFinite(n) && n > 0 ? Math.min(8, Math.round(n)) : 4;
});

const pipelineMode = computed(() => pipeline.value || ideas.value.some(isPipelineIdea));
const noOpportunity = computed(() => (
  pipelineMode.value && !ideas.value.length && gate.value && gate.value.proceed === false
));
const pageTitle = computed(() => 'Ideas you can test from this news');
const story = computed(() => ({
  url: newsUrl.value,
  title: newsTitle.value,
  description: newsDescription.value,
  industry: industry.value,
  signalType: source.value?.signalType || '',
  whyIdea: source.value?.whyIdea || '',
  source: source.value?.source || '',
  newsId: source.value?.newsId || '',
}));
const facts = computed(() => storyFacts(story.value));
const visibleIdeas = computed(() => ideas.value.filter((row) => !hidden.value.includes(ideaKey(row))));
const steps = computed(() => (Array.isArray(plan.value?.steps) ? plan.value.steps : []));

/** @returns {'ok' | 'missing' | 'replaced'} */
async function hydrateSource() {
  sourceMissing.value = false;
  let resolved = resolveIdeaSource(route.query);
  if (!resolved && typeof route.query.src === 'string' && route.query.src) {
    source.value = null;
    sourceMissing.value = true;
    return 'missing';
  }
  if (resolved?.url && !resolved.src) {
    const legacy = {
      ...resolved,
      ideaCount: route.query.ideaCount,
    };
    const src = await rememberIdeaSource(legacy);
    if (src) {
      resolved = { ...legacy, src };
      source.value = resolved;
      await router.replace({ name: 'idea', query: { src } });
      return 'replaced';
    }
  }
  source.value = resolved;
  return 'ok';
}

function goBack() {
  if (window.history.length > 1) {
    router.back();
    return;
  }
  router.push({ name: 'research' });
}

function refreshWork() {
  savedWork.value = loadWork(story.value);
}

function noteFor(idea) {
  if (!savedIds.value.includes(idea.id) && savedWork.value?.ideaTitle !== idea.title) return '';
  const work = savedWork.value;
  if (!work || work.ideaTitle !== idea.title) return savedIds.value.includes(idea.id) ? 'Saved' : '';
  const next = work.nextStep ? ` · Next: ${work.nextStep}` : '';
  return `Saved · ${work.formatLabel || 'Demo'}${next}`;
}

async function onNotUseful(idea) {
  const key = ideaKey(idea);
  ratingId.value = idea.id || key;
  try {
    if (idea.id) await rateIdea(idea.id, 'not_useful');
  } catch {
    // Hide the card even if the rating call fails.
  }
  if (!hidden.value.includes(key)) hidden.value = [...hidden.value, key];
  if (selectedKey.value === key) resetSelection();
  ratingId.value = '';
}

async function onSave(idea) {
  if (!idea?.id) return;
  await saveIdeaCard(idea.id);
  rememberWork(story.value, {
    ideaTitle: idea.title || '',
    format: format.value,
    formatLabel: formatLabel(format.value),
    planId: plan.value?.planId || '',
    nextStep: nextStepTitle(plan.value),
  });
  refreshWork();
}

async function onBuild() {
  const idea = visibleIdeas.value.find((row) => ideaKey(row) === selectedKey.value);
  if (!idea) return;
  await build(idea, story.value);
  refreshWork();
}

function onToggle(stepKey, done) {
  if (!isReady.value) return;
  toggleStep(stepKey, done);
}

function applyProfile(data) {
  if (!data) return;
  form.persona = data.persona || form.persona;
  form.goal90d = data.goal90d || form.goal90d;
  form.incomeBand = data.incomeBand || form.incomeBand;
  form.capitalBand = data.capitalBand || form.capitalBand;
  form.investPct = Number(data.investPct) || form.investPct;
  form.hoursPerWeek = Number(data.hoursPerWeek) || form.hoursPerWeek;
  if (Array.isArray(data.industries) && data.industries.length) {
    form.industries = [...data.industries];
  }
}

async function loadIdeas(force = false) {
  if (!newsUrl.value) return;
  if (!form.industries.length) {
    form.industries = [industry.value || 'AI'];
  }
  await runFromNews({
    url: newsUrl.value,
    title: newsTitle.value,
    description: newsDescription.value,
    industry: industry.value,
    signalType: source.value?.signalType || '',
    whyIdea: source.value?.whyIdea || '',
    force,
  });
}

async function refine() {
  refineError.value = '';
  try {
    const data = await saveProfile({
      ...form,
      consent: true,
      industries: form.industries?.length ? form.industries : [industry.value || 'AI'],
    });
    applyProfile(data);
    refineOpen.value = false;
    await loadIdeas(true);
  } catch (err) {
    refineError.value = err.message || 'Could not refine these ideas.';
  }
}

async function bootFromRoute() {
  const status = await hydrateSource();
  if (status === 'replaced') return;
  hidden.value = [];
  resetSelection();
  refreshWork();
  if (!form.industries.length) {
    form.industries = [industry.value || 'AI'];
  }
  await loadIdeas(false);
}

onMounted(async () => {
  try {
    applyProfile(await load());
  } catch {
    // Starter profile is created by the idea call.
  }
  await bootFromRoute();
});

watch(
  () => String(route.query.src || '') + '|' + String(route.query.url || ''),
  () => bootFromRoute(),
);

watch(plan, () => refreshWork());
</script>

<template>
  <main class="account-page idea-page">
    <button type="button" class="page-back" @click="goBack">← Back</button>

    <header class="account-page__hero">
      <p class="account-page__kicker">Idea</p>
      <h1>{{ pageTitle }}</h1>
      <p v-if="newsTitle">
        From:
        <a v-if="newsUrl" :href="newsUrl" target="_blank" rel="noopener noreferrer">{{ newsTitle }}</a>
        <template v-else>{{ newsTitle }}</template>
      </p>
      <p v-else>Open a story, then choose Get an idea.</p>
    </header>

    <template v-if="sourceMissing">
      <p class="account-empty">This idea link expired in this tab. Open the finding again from research.</p>
      <RouterLink class="btn btn--primary" :to="{ name: 'research' }">Back to research</RouterLink>
    </template>

    <template v-else-if="!newsUrl">
      <p class="account-empty">Pick a finding first so we can score ideas from that story.</p>
      <RouterLink class="btn btn--primary" :to="{ name: 'research' }">Back to research</RouterLink>
    </template>

    <template v-else>
      <StoryFacts :facts="facts" :url="newsUrl" :source="story.source" />

      <p v-if="limitReached" class="account-notice">
        Daily idea limit reached.
        <RouterLink to="/pricing">See plans</RouterLink>
      </p>

      <PageSkeleton
        v-if="loading && !visibleIdeas.length && !limitReached"
        variant="ideas"
        :rows="expectedCount"
        :label="scoringLabel"
      />

      <p v-else-if="error && !visibleIdeas.length && !limitReached" class="form-error" role="alert">{{ error }}</p>

      <NoOpportunity v-else-if="!loading && noOpportunity" :gate="gate" />

      <p v-else-if="!loading && !visibleIdeas.length && !limitReached" class="account-empty">
        {{ emptyReason || 'This story does not support a business yet.' }}
      </p>

      <template v-else-if="visibleIdeas.length">
        <p class="idea-page__sort-note">
          {{ pipelineMode
            ? 'Social media first, then education, then other offers. Scores rank within each type.'
            : 'Each card is a different offer. Higher scores are a closer fit.' }}
        </p>
        <IdeaList
          :ideas="visibleIdeas"
          :selected-key="selectedKey"
          :rating-id="ratingId"
          :saving-id="savingId"
          :saved-ids="savedIds"
          :saved-note="noteFor"
          :facts="facts"
          :format="format"
          :budget-minutes="budgetMinutes"
          :submitting="building"
          :error="buildError"
          :plan="plan"
          :plan-error="planError"
          :build-stopped="buildStopped"
          :path="path"
          :path-totals="pathTotals"
          :progress="progress"
          :steps="steps"
          :building="isBuilding && !buildStopped"
          :stage-text="stageText"
          :stage="activeStage"
          @use="select"
          @not-useful="onNotUseful"
          @save="onSave"
          @update:format="format = $event"
          @update:budget="budgetMinutes = $event"
          @build="onBuild"
          @update:path="setPath"
          @toggle="onToggle"
          @open-step="openStep"
        />
        <PageSkeleton v-if="loading" variant="ideas" :rows="1" :label="scoringLabel" />
        <p v-if="error && visibleIdeas.length" class="form-error" role="alert">{{ error }}</p>
      </template>

      <section v-if="newsUrl && !limitReached" class="account-card">
        <h2>Refine more</h2>
        <p class="auth-field__hint">Answer only what you want. We rescore ideas with your answers.</p>
        <button type="button" class="btn btn--ghost" @click="refineOpen = !refineOpen">
          {{ refineOpen ? 'Hide refine' : 'Refine profile answers' }}
        </button>
        <form v-if="refineOpen" class="account-form" @submit.prevent="refine">
          <label class="auth-field">
            <span class="auth-field__label">Persona</span>
            <select v-model="form.persona">
              <option value="student">Student</option>
              <option value="fresher">Fresher</option>
              <option value="working">Working</option>
              <option value="self_employed">Self-employed</option>
              <option value="founder">Founder</option>
            </select>
          </label>
          <label class="auth-field">
            <span class="auth-field__label">90-day goal</span>
            <select v-model="form.goal90d">
              <option value="first_income">First income</option>
              <option value="side_income">Side income</option>
              <option value="start_business">Start a business</option>
              <option value="switch_job">Switch job</option>
              <option value="learn">Learn</option>
            </select>
          </label>
          <label class="auth-field">
            <span class="auth-field__label">Income band</span>
            <select v-model="form.incomeBand">
              <option value="0">₹0</option>
              <option value="under_15k">Under ₹15k</option>
              <option value="15_30">₹15–30k</option>
              <option value="30_50">₹30–50k</option>
              <option value="50_100">₹50k–1L</option>
              <option value="over_100">Over ₹1L</option>
            </select>
          </label>
          <label class="auth-field">
            <span class="auth-field__label">Hours per week</span>
            <select v-model.number="form.hoursPerWeek">
              <option :value="5">5</option>
              <option :value="10">10</option>
              <option :value="20">20</option>
              <option :value="40">40+</option>
            </select>
          </label>
          <p v-if="refineError" class="form-error">{{ refineError }}</p>
          <button class="btn btn--primary" type="submit" :disabled="saving || loading">
            {{ saving || loading ? 'Updating…' : 'Update ideas' }}
          </button>
        </form>
      </section>
    </template>

    <div v-if="timingPrompt" class="timing-prompt" role="dialog" aria-modal="true" aria-label="How long did this take">
      <p>How many minutes did this step take?</p>
      <input v-model="timingMinutes" type="number" min="0" max="1440" inputmode="numeric" />
      <button type="button" class="btn btn--primary" :disabled="timingSaving" @click="submitTiming()">
        {{ timingSaving ? 'Saving…' : 'Save' }}
      </button>
      <button type="button" class="btn btn--ghost" @click="dismissTiming">Skip</button>
    </div>
  </main>
</template>
