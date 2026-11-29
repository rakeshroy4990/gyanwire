<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { useAuth } from '../composables/useAuth.js';
import { useIdeaCollections } from '../composables/useIdeaCollections.js';
import { ideaKey } from '../services/ideaCards.js';
import { ideaLocationFor } from '../services/newsIdeaLocation.js';
import { keptLabel, planLine, progressPercent } from '../utils/collectionView.js';
import { signalLabel } from '../utils/newsCard.js';
import ArticleLink from '../components/ui/ArticleLink.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import PageSkeleton from '../components/ui/PageSkeleton.vue';

const route = useRoute();
const router = useRouter();
const { isAuthenticated, openLoginPopup } = useAuth();
const shelf = useIdeaCollections();

const loading = ref(true);
const error = ref('');
const missing = ref(false);
const collection = ref(null);
const ideas = ref([]);
const plans = ref([]);
const removing = ref(false);
const openingIdeas = ref(false);

const leadPlan = computed(() => plans.value[0] || null);
const kicker = computed(() => {
  const row = collection.value;
  if (!row) return '';
  return [signalLabel(row.signalType) || row.industry, row.source, keptLabel(row.createdAt)]
    .filter(Boolean)
    .join(' · ');
});

async function load(id) {
  if (!isAuthenticated.value) {
    loading.value = false;
    collection.value = null;
    return;
  }
  loading.value = true;
  error.value = '';
  missing.value = false;
  try {
    const data = await shelf.open(id);
    collection.value = data?.collection || null;
    ideas.value = Array.isArray(data?.ideas) ? data.ideas : [];
    plans.value = Array.isArray(data?.plans) ? data.plans : [];
    if (!collection.value) missing.value = true;
  } catch (err) {
    collection.value = null;
    ideas.value = [];
    plans.value = [];
    if (err?.status === 404) missing.value = true;
    else error.value = err?.message || 'Could not open that collection.';
  } finally {
    loading.value = false;
  }
}

async function getIdeas() {
  const row = collection.value;
  if (!row?.newsUrl) return;
  openingIdeas.value = true;
  try {
    const location = await ideaLocationFor({
      url: row.newsUrl,
      title: row.title,
      description: row.why || '',
      industry: row.industry || '',
      signalType: row.signalType || '',
      whyIdea: row.why || '',
      source: row.source || '',
    }, row.industry || '');
    await router.push(location);
  } finally {
    openingIdeas.value = false;
  }
}

function ideaTo(idea) {
  const row = collection.value || {};
  const key = ideaKey(idea);
  return {
    name: 'idea',
    query: {
      url: row.newsUrl || '',
      title: row.title || '',
      industry: row.industry || '',
    },
    hash: key ? `#idea-${key}` : undefined,
  };
}

async function onRemove() {
  const row = collection.value;
  if (!row?.id || removing.value) return;
  removing.value = true;
  try {
    const previous = await shelf.remove(row.id);
    toast('Removed from my ideas', {
      action: previous
        ? { label: 'Undo', onClick: () => shelf.start(previous).catch(() => {}) }
        : undefined,
    });
    await router.push({ name: 'my-ideas' });
  } catch (err) {
    error.value = err?.message || 'Could not remove that collection.';
  } finally {
    removing.value = false;
  }
}

watch(() => [route.params.id, isAuthenticated.value], () => {
  const id = String(route.params.id || '');
  if (id) load(id);
}, { immediate: true });
</script>

<template>
  <main class="page idea-collection">
    <RouterLink class="page-back" :to="{ name: 'my-ideas' }">← My ideas</RouterLink>

    <EmptyState
      v-if="!isAuthenticated && !loading"
      title="Sign in to open this collection"
      text="Collections stay with your account."
    >
      <button type="button" class="btn btn--primary" @click="openLoginPopup()">Sign in</button>
    </EmptyState>

    <PageSkeleton v-else-if="loading" variant="compact" label="Opening collection" />

    <p v-else-if="error" class="form-error" role="alert">{{ error }}</p>

    <EmptyState
      v-else-if="missing || !collection"
      title="This collection is gone"
      text="It was removed, or the link is no longer yours."
    >
      <RouterLink class="btn btn--primary" :to="{ name: 'my-ideas' }">Back to my ideas</RouterLink>
    </EmptyState>

    <template v-else>
      <header class="idea-collection__head">
        <p v-if="kicker" class="idea-collection__kicker">{{ kicker }}</p>
        <h1>{{ collection.title }}</h1>
        <p v-if="collection.why" class="idea-collection__why">{{ collection.why }}</p>
        <div class="idea-collection__actions">
          <RouterLink
            v-if="leadPlan"
            class="btn btn--primary"
            :to="{ name: 'action-plan', params: { id: leadPlan.planId } }"
          >
            Continue
          </RouterLink>
          <button
            type="button"
            class="btn"
            :class="leadPlan ? 'btn--ghost' : 'btn--primary'"
            :disabled="openingIdeas"
            @click="getIdeas"
          >
            Get ideas
          </button>
          <ArticleLink :href="collection.newsUrl" />
        </div>
      </header>

      <section v-if="plans.length" class="idea-collection__section" aria-labelledby="collection-plans">
        <h2 id="collection-plans">Plans from this story</h2>
        <ul class="idea-collection__plans">
          <li v-for="plan in plans" :key="plan.planId">
            <RouterLink class="plan-row" :to="{ name: 'action-plan', params: { id: plan.planId } }">
              <span class="plan-row__copy">
                <span class="plan-row__title">{{ plan.label || 'First-week plan' }}</span>
                <span class="plan-row__meta">
                  {{ [keptLabel(plan.createdAt), planLine(plan.stepsDone, plan.stepsTotal)].filter(Boolean).join(' · ') }}
                </span>
              </span>
              <span
                v-if="plan.stepsTotal"
                class="plan-row__meter"
                role="progressbar"
                :aria-valuenow="progressPercent(plan.stepsDone, plan.stepsTotal)"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="planLine(plan.stepsDone, plan.stepsTotal)"
              >
                <span :style="{ width: `${progressPercent(plan.stepsDone, plan.stepsTotal)}%` }" />
              </span>
            </RouterLink>
          </li>
        </ul>
      </section>

      <section class="idea-collection__section" aria-labelledby="collection-ideas">
        <h2 id="collection-ideas">{{ ideas.length === 1 ? '1 idea' : `${ideas.length} ideas` }}</h2>
        <ul v-if="ideas.length" class="idea-collection__ideas">
          <li v-for="idea in ideas" :key="idea.id">
            <RouterLink class="kept-idea" :to="ideaTo(idea)">
              <span v-if="idea.saved" class="kept-idea__flag">Kept</span>
              <span class="kept-idea__title">{{ idea.title }}</span>
              <span v-if="idea.who" class="kept-idea__meta">For {{ idea.who }}</span>
              <span v-if="idea.price" class="kept-idea__meta">{{ idea.price }}</span>
              <span v-if="idea.whyNow" class="kept-idea__why">{{ idea.whyNow }}</span>
            </RouterLink>
          </li>
        </ul>
        <p v-else class="idea-collection__quiet">
          No ideas in this collection yet. Get ideas when you want them. They stay with this story.
        </p>
      </section>

      <button type="button" class="idea-collection__remove" :disabled="removing" @click="onRemove">
        Remove from my ideas
      </button>
    </template>
  </main>
</template>
