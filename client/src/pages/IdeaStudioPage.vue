<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { Columns3, Lock, SlidersHorizontal } from '@lucide/vue';
import { useIdeaStudio } from '../composables/useIdeaStudio.js';
import { useIdeaCollections } from '../composables/useIdeaCollections.js';
import { usePageNav } from '../composables/usePageNav.js';
import { useUsage } from '../composables/useUsage.js';
import { useUiStore } from '../stores/ui.store.js';
import { ideaKey } from '../services/ideaCards.js';
import FlowRail from '../components/flow/FlowRail.vue';
import StoryPanel from '../components/ideas/StoryPanel.vue';
import IdeaStudioCard from '../components/ideas/IdeaStudioCard.vue';
import LaunchChooser from '../components/ideas/LaunchChooser.vue';
import CompareDrawer from '../components/ideas/CompareDrawer.vue';
import RefineDialog from '../components/ideas/RefineDialog.vue';
import NoOpportunity from '../components/ideas/NoOpportunity.vue';
import ArticleLink from '../components/ui/ArticleLink.vue';
import PageSkeleton from '../components/ui/PageSkeleton.vue';
import EmptyState from '../components/ui/EmptyState.vue';

defineOptions({ name: 'IdeaStudioPage' });

const router = useRouter();
const { goPrevious } = usePageNav();
const ui = useUiStore();
const { refreshUsage } = useUsage();
const studio = useIdeaStudio();
const shelf = useIdeaCollections();
const {
  story,
  sourceMissing,
  visibleIdeas,
  pipelineMode,
  signalUnreadable,
  noOpportunity,
  expectedCount,
  loading,
  error,
  limitReached,
  gate,
  emptyReason,
  stageLabel,
  demandPulse,
  scholarEvidence,
  verifiedFacts,
  currentProfile,
  savingId,
  savedIds,
  ratingId,
  savedWork,
  compareKeys,
  compareIdeas,
  maxCompare,
  selectedKey,
  format,
  budgetMinutes,
  building,
  buildError,
  plan,
  planError,
  buildStopped,
  isBuilding,
  isReady,
  activeStage,
  planLimitReached,
  profileSaving,
} = studio;

const compareOpen = ref(false);
const refineOpen = ref(false);
const refineError = ref('');
const launchedKey = ref('');

const hasStory = computed(() => Boolean(story.value.url || story.value.newsId));
const hardError = computed(() => {
  if (!error.value || limitReached.value) return '';
  if (/no idea fit/i.test(error.value)) return '';
  return error.value;
});
const showEmpty = computed(() => !loading.value && !limitReached.value && !noOpportunity.value
  && !signalUnreadable.value && !visibleIdeas.value.length && !hardError.value);
const bestKey = computed(() => {
  const first = visibleIdeas.value[0];
  return first ? ideaKey(first) : '';
});
const continueWork = computed(() => (savedWork.value?.planId && !launchedKey.value ? savedWork.value : null));
const listTitle = computed(() => {
  const n = visibleIdeas.value.length;
  if (loading.value && !n) return 'Finding ideas';
  if (signalUnreadable.value) return 'Could not read this story';
  if (noOpportunity.value) return 'Not a business opportunity';
  return n === 1 ? '1 idea from this story' : `${n} ideas from this story`;
});

function goBack() {
  goPrevious();
}

async function onSave(idea) {
  const ok = await studio.save(idea);
  if (!ok) return;
  let id = '';
  if (story.value.url) {
    try {
      const result = await shelf.start(story.value);
      id = result?.collection?.id || '';
    } catch {
      id = '';
    }
  }
  toast.success('Saved to My ideas', {
    action: {
      label: 'Open',
      onClick: () => router.push(id
        ? { name: 'idea-collection', params: { id } }
        : { name: 'my-ideas' }),
    },
  });
}

async function onNotUseful(idea) {
  await studio.notUseful(idea);
  toast('Hidden. We will show fewer ideas like this.');
}

function onCompare(idea) {
  if (!studio.toggleCompare(idea)) toast(`Compare holds ${maxCompare} ideas. Remove one first.`);
}

function onUseFromCompare(idea) {
  compareOpen.value = false;
  if (selectedKey.value !== ideaKey(idea)) studio.select(idea);
  requestAnimationFrame(() => {
    document.getElementById(`idea-${ideaKey(idea)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

async function onBuild(idea, options = {}) {
  launchedKey.value = ideaKey(idea);
  await studio.buildContentPlan(idea, options);
}

async function onRefine(form) {
  refineError.value = '';
  try {
    await studio.refine(form);
    refineOpen.value = false;
    refreshUsage();
  } catch (err) {
    refineError.value = err.message || 'Could not rescore these ideas.';
  }
}

watch(limitReached, (hit) => {
  if (hit) ui.openLimit('idea');
});

watch(planLimitReached, (hit) => {
  if (hit) ui.openLimit('plan', { message: buildError.value });
});

watch(loading, (now, before) => {
  if (before && !now) refreshUsage();
});

watch([plan, isReady], ([value, ready]) => {
  if (!launchedKey.value || !value?.planId || !ready || value.buildStatus === 'building') return;
  const id = value.planId;
  launchedKey.value = '';
  router.push({ name: 'action-plan', params: { id } });
});

onMounted(() => studio.boot());
</script>

<template>
  <main class="page studio-page">
    <div class="studio-page__bar">
      <button type="button" class="page-back" @click="goBack">← Back</button>
      <FlowRail :current="plan?.planId ? 'plan' : 'idea'" :links="{ story: { name: 'research' } }" />
      <ArticleLink class="studio-page__article" :href="story.url" />
    </div>

    <EmptyState
      v-if="sourceMissing"
      title="This idea link expired"
      text="Open the story again from the news feed to get fresh ideas."
    >
      <RouterLink class="btn btn--primary" :to="{ name: 'research' }">Back to news</RouterLink>
    </EmptyState>

    <EmptyState
      v-else-if="!hasStory"
      title="Pick a story first"
      text="Choose a story in the news feed, then press Get an idea."
    >
      <RouterLink class="btn btn--primary" :to="{ name: 'research' }">Browse news</RouterLink>
    </EmptyState>

    <div v-else class="studio">
      <div class="studio__story">
        <StoryPanel
          :story="story"
          :verified-facts="verifiedFacts"
          :demand-pulse="demandPulse"
          :scholar-evidence="scholarEvidence"
        />
      </div>

      <section class="studio__ideas" aria-labelledby="ideas-title">
        <div v-if="continueWork" class="studio-continue">
          <div>
            <p class="studio-continue__label">You started a plan from this story</p>
            <p class="studio-continue__title">
              {{ continueWork.ideaTitle }}
              <template v-if="continueWork.nextStep"> · Next: {{ continueWork.nextStep }}</template>
            </p>
          </div>
          <RouterLink class="btn btn--primary" :to="{ name: 'action-plan', params: { id: continueWork.planId } }">
            Continue plan
          </RouterLink>
        </div>

        <header class="studio__head">
          <div>
            <h2 id="ideas-title" class="studio__title">{{ listTitle }}</h2>
            <p v-if="visibleIdeas.length" class="studio__note">
              Each card is a different offer. Start here is the one to try first.
            </p>
          </div>
          <button
            v-if="visibleIdeas.length && !limitReached"
            type="button"
            class="btn btn--ghost"
            @click="refineOpen = true"
          >
            <SlidersHorizontal class="ui-icon" aria-hidden="true" /> Fit to me
          </button>
        </header>

        <EmptyState
          v-if="limitReached && !visibleIdeas.length"
          :icon="Lock"
          title="You have used today’s ideas"
          text="Your count resets at midnight UTC. Pro gives you 30 a day."
        >
          <button type="button" class="btn btn--primary" @click="ui.openLimit('idea')">See options</button>
        </EmptyState>

        <PageSkeleton
          v-else-if="loading && !visibleIdeas.length"
          variant="ideas"
          :rows="expectedCount"
          :label="stageLabel || 'Scoring ideas'"
        />
        <p v-else-if="hardError && !visibleIdeas.length" class="form-error" role="alert">{{ hardError }}</p>
        <EmptyState
          v-else-if="!loading && signalUnreadable"
          title="Could not read enough detail from this article"
          :text="emptyReason || 'The publisher may be blocking automated readers or the AI check timed out. No daily idea credit was charged.'"
        >
          <div class="no-opportunity__actions">
            <button type="button" class="btn btn--primary" @click="studio.run(true)">Try again</button>
            <RouterLink class="btn btn--ghost" :to="{ name: 'research' }">Back to news</RouterLink>
          </div>
        </EmptyState>
        <NoOpportunity
          v-else-if="!loading && noOpportunity"
          :gate="gate"
          :loading="loading"
          @retry="studio.run(true)"
        />
        <EmptyState
          v-else-if="showEmpty"
          title="No clear business in this story yet"
          :text="emptyReason || 'Nobody has a reason to pay here today. Try a launch, funding or rule-change story.'"
        >
          <RouterLink class="btn btn--primary" :to="{ name: 'research' }">Pick another story</RouterLink>
        </EmptyState>

        <ul v-if="visibleIdeas.length" class="studio__list">
          <li v-for="(idea, index) in visibleIdeas" :key="ideaKey(idea) || index">
            <IdeaStudioCard
              :idea="idea"
              :best="ideaKey(idea) === bestKey"
              :open="selectedKey === ideaKey(idea)"
              :dimmed="Boolean(selectedKey) && selectedKey !== ideaKey(idea)"
              :rating="ratingId === idea.id"
              :saving="savingId === idea.id"
              :saved="savedIds.includes(idea.id)"
              :comparing="compareKeys.includes(ideaKey(idea))"
              :compare-full="compareKeys.length >= maxCompare"
              @use="studio.select"
              @not-useful="onNotUseful"
              @save="onSave"
              @compare="onCompare"
            >
              <LaunchChooser
                v-if="selectedKey === ideaKey(idea)"
                :idea="idea"
                :format="format"
                :budget-minutes="budgetMinutes"
                :submitting="building"
                :building="launchedKey === ideaKey(idea) && isBuilding && !buildStopped"
                :stage="activeStage"
                :error="buildError || planError"
                :stopped="launchedKey === ideaKey(idea) && buildStopped"
                :limit-reached="planLimitReached"
                @update:format="format = $event"
                @update:budget="budgetMinutes = $event"
                @build="onBuild(idea, $event)"
                @limit="ui.openLimit('plan')"
              />
            </IdeaStudioCard>
          </li>
        </ul>
        <PageSkeleton v-if="loading && visibleIdeas.length" variant="ideas" :rows="1" :label="stageLabel || 'Scoring ideas'" />
        <p v-if="hardError && visibleIdeas.length" class="form-error" role="alert">{{ hardError }}</p>
      </section>
    </div>

    <div v-if="compareKeys.length" class="compare-bar" role="region" aria-label="Compare ideas">
      <Columns3 class="ui-icon" aria-hidden="true" />
      <span>{{ compareKeys.length }} of {{ maxCompare }} picked</span>
      <button type="button" class="result__textbtn" @click="compareKeys = []">Clear</button>
      <button type="button" class="btn btn--primary" :disabled="compareKeys.length < 2" @click="compareOpen = true">
        Compare
      </button>
    </div>

    <CompareDrawer
      v-model:open="compareOpen"
      :ideas="compareIdeas"
      @use="onUseFromCompare"
      @remove="onCompare"
    />
    <RefineDialog
      v-model:open="refineOpen"
      :saving="profileSaving || loading"
      :error="refineError"
      :profile="currentProfile"
      @submit="onRefine"
    />
  </main>
</template>
