<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useIdeas } from '../composables/useIdeas.js';
import { useInlinePlan } from '../composables/useInlinePlan.js';
import { resolveIdeaSource } from '../services/ideaSource.js';
import { ideaKey } from '../services/ideaCards.js';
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
const hidden = ref([]);
const ratingId = ref('');
const savedWork = ref(null);

const {
  ideas,
  loading,
  error,
  limitReached,
  gate,
  pipeline,
  emptyReason,
  stageLabel,
  runFromNews,
  save: saveIdeaCard,
  savingId,
  savedIds,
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

const source = computed(() => {
  const resolved = resolveIdeaSource(route.query) || {};
  const title = resolved.title || (typeof route.query.title === 'string' ? route.query.title : '');
  return {
    url: resolved.url || (typeof route.query.url === 'string' ? route.query.url : ''),
    title,
    description: resolved.description || '',
    industry: resolved.industry || '',
    signalType: resolved.signalType || '',
    whyIdea: resolved.whyIdea || '',
    source: resolved.source || '',
    newsId: String(route.params.id || resolved.newsId || ''),
  };
});

const facts = computed(() => storyFacts(source.value));
const pageTitle = computed(() => source.value.title || 'Ideas you can test from this news');
const visibleIdeas = computed(() => ideas.value.filter((row) => !hidden.value.includes(ideaKey(row))));
const noOpportunity = computed(() => (
  pipeline.value && !visibleIdeas.value.length && gate.value && gate.value.proceed === false
));
const hardError = computed(() => {
  if (!error.value || limitReached.value) return '';
  if (/no idea fit/i.test(error.value)) return '';
  if (/no url/i.test(error.value) && !visibleIdeas.value.length) return '';
  return error.value;
});
const showEmpty = computed(() => (
  !loading.value
  && !limitReached.value
  && !noOpportunity.value
  && !visibleIdeas.value.length
  && !hardError.value
));
const emptyCopy = computed(() => {
  if (/no url/i.test(error.value || '')) return error.value;
  return emptyReason.value || 'This story does not support a business yet.';
});
const steps = computed(() => (Array.isArray(plan.value?.steps) ? plan.value.steps : []));

function refreshWork() {
  savedWork.value = loadWork(source.value);
}

function noteFor(idea) {
  if (!savedIds.value.includes(idea.id) && savedWork.value?.ideaTitle !== idea.title) return '';
  const work = savedWork.value;
  if (!work || work.ideaTitle !== idea.title) return savedIds.value.includes(idea.id) ? 'Saved' : '';
  const next = work.nextStep ? ` · Next: ${work.nextStep}` : '';
  return `Saved · ${work.formatLabel || 'Demo'}${next}`;
}

async function load() {
  hidden.value = [];
  resetSelection();
  refreshWork();
  if (!source.value.url) {
    error.value = 'This news item has no url.';
    ideas.value = [];
    return;
  }
  await runFromNews({
    url: source.value.url,
    title: source.value.title,
    description: source.value.description,
    industry: source.value.industry,
    signalType: source.value.signalType,
    whyIdea: source.value.whyIdea,
    newsId: source.value.newsId,
  });
}

function goBack() {
  router.push({ name: 'research' });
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
  rememberWork(source.value, {
    ideaTitle: idea.title || '',
    format: format.value,
    formatLabel: formatLabel(format.value),
    planId: plan.value?.planId || savedWork.value?.planId || '',
    nextStep: nextStepTitle(plan.value) || savedWork.value?.nextStep || '',
  });
  refreshWork();
}

async function onBuild() {
  const idea = visibleIdeas.value.find((row) => ideaKey(row) === selectedKey.value);
  if (!idea) return;
  await build(idea, source.value);
  refreshWork();
}

function onToggle(stepKey, done) {
  if (!isReady.value) return;
  toggleStep(stepKey, done);
}

watch(
  () => `${route.params.id || ''}|${route.query.src || ''}|${route.query.url || ''}`,
  () => { load(); },
  { immediate: true },
);

watch(plan, () => refreshWork());
</script>

<template>
  <main class="account-page news-ideas-page">
    <button type="button" class="page-back" @click="goBack">← Back</button>

    <header class="account-page__hero">
      <p class="account-page__kicker">Ideas from this news</p>
      <h1>{{ pageTitle }}</h1>
    </header>

    <StoryFacts :facts="facts" :url="source.url" :source="source.source" />

    <div v-if="limitReached && !visibleIdeas.length" class="news-ideas-page__limit" role="status">
      <p>{{ error || 'Daily idea limit reached.' }}</p>
      <a class="btn btn--primary" href="/pricing">See plans</a>
    </div>

    <template v-else>
      <p v-if="limitReached" class="account-notice">
        {{ error || 'Daily idea limit reached.' }}
        <RouterLink to="/pricing">See plans</RouterLink>
      </p>

      <p v-if="savedWork && !plan" class="idea-return">
        {{ savedWork.ideaTitle }}
        <template v-if="savedWork.formatLabel"> · {{ savedWork.formatLabel }}</template>
        <template v-if="savedWork.nextStep"> · Next: {{ savedWork.nextStep }}</template>
        <RouterLink
          v-if="savedWork.planId"
          :to="{ name: 'action-plan', params: { id: savedWork.planId } }"
        >Open plan</RouterLink>
      </p>

      <PageSkeleton
        v-if="loading && !visibleIdeas.length"
        variant="ideas"
        :rows="3"
        :label="stageLabel || 'Scoring ideas'"
      />
      <p v-else-if="hardError && !visibleIdeas.length" class="form-error" role="alert">{{ hardError }}</p>
      <NoOpportunity v-else-if="!loading && noOpportunity" :gate="gate" />
      <p v-else-if="showEmpty" class="account-empty">{{ emptyCopy }}</p>

      <template v-else-if="visibleIdeas.length">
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
        <PageSkeleton
          v-if="loading"
          variant="ideas"
          :rows="1"
          :label="stageLabel || 'Scoring ideas'"
        />
        <p v-if="hardError" class="form-error" role="alert">{{ hardError }}</p>
      </template>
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
