<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { toast } from 'vue-sonner';
import { X } from '@lucide/vue';
import { useAuth } from '../composables/useAuth.js';
import { useIdeaCollections } from '../composables/useIdeaCollections.js';
import {
  COLLECTION_FILTERS,
  collectionCountLabel,
  filterCollections,
  keptLabel,
  progressPercent,
} from '../utils/collectionView.js';
import { signalLabel } from '../utils/newsCard.js';
import EmptyState from '../components/ui/EmptyState.vue';
import PageSkeleton from '../components/ui/PageSkeleton.vue';

const { isAuthenticated, openLoginPopup } = useAuth();
const { rows, load: loadShelf, clear, remove, start } = useIdeaCollections();
const loading = ref(false);
const error = ref('');
const query = ref('');
const stage = ref('all');
const removingId = ref('');

const showTools = computed(() => rows.value.length >= 4);
const visible = computed(() => filterCollections(rows.value, {
  query: query.value,
  stage: stage.value,
}));
const countLabel = computed(() => {
  const total = rows.value.length;
  if (!total) return '';
  if (visible.value.length === total) return collectionCountLabel(total);
  return `${visible.value.length} of ${collectionCountLabel(total)}`;
});

async function load() {
  if (!isAuthenticated.value) {
    clear();
    loading.value = false;
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    await loadShelf(true);
  } catch (err) {
    error.value = err?.message || 'Could not load your ideas.';
  } finally {
    loading.value = false;
  }
}

function kicker(row) {
  return signalLabel(row.signalType) || row.industry || 'Story';
}

function clearTools() {
  query.value = '';
  stage.value = 'all';
}

async function onRemove(row) {
  if (!row?.id || removingId.value) return;
  removingId.value = row.id;
  try {
    const previous = await remove(row.id);
    toast('Removed from my ideas', {
      action: previous
        ? { label: 'Undo', onClick: () => start(previous).catch(() => {}) }
        : undefined,
    });
  } catch (err) {
    error.value = err?.message || 'Could not remove that story.';
  } finally {
    removingId.value = '';
  }
}

onMounted(load);
watch(isAuthenticated, load);
</script>

<template>
  <main class="page idea-shelf">
    <header class="idea-shelf__head">
      <h1>My ideas</h1>
      <p>Stories you chose to keep. Reading the news does not add them here.</p>
      <p v-if="countLabel" class="idea-shelf__count">{{ countLabel }}</p>
    </header>

    <EmptyState
      v-if="!isAuthenticated"
      title="Sign in to see your ideas"
      text="Collections you start from a story live here."
    >
      <button type="button" class="btn btn--primary" @click="openLoginPopup()">Sign in</button>
    </EmptyState>

    <PageSkeleton v-else-if="loading" variant="options" :rows="6" label="Loading your ideas" />

    <p v-else-if="error" class="form-error" role="alert">{{ error }}</p>

    <EmptyState
      v-else-if="!rows.length"
      title="Nothing kept yet"
      text="Getting ideas from a story leaves it in the feed. On a story, choose Start a collection and it lands here."
    >
      <RouterLink class="btn btn--primary" :to="{ name: 'research' }">Browse news</RouterLink>
    </EmptyState>

    <template v-else>
      <div v-if="showTools" class="idea-shelf__tools">
        <label class="idea-shelf__search">
          <span class="sr-only">Search collections</span>
          <input
            v-model="query"
            type="search"
            placeholder="Search stories you kept"
            autocomplete="off"
          />
        </label>
        <div class="idea-shelf__filters" role="group" aria-label="Filter collections">
          <button
            v-for="filter in COLLECTION_FILTERS"
            :key="filter.id"
            type="button"
            class="idea-shelf__filter"
            :aria-pressed="stage === filter.id"
            @click="stage = filter.id"
          >
            {{ filter.label }}
          </button>
        </div>
      </div>

      <EmptyState
        v-if="!visible.length"
        title="Nothing matches"
        text="Try another word, or show every collection."
      >
        <button type="button" class="btn btn--ghost" @click="clearTools">Clear</button>
      </EmptyState>

      <ul v-else class="idea-shelf__grid">
        <li v-for="row in visible" :key="row.id" class="collection-card-wrap">
          <RouterLink
            class="collection-card"
            :class="`collection-card--${row.stage || 'kept'}`"
            :to="{ name: 'idea-collection', params: { id: row.id } }"
          >
            <p class="collection-card__kicker">
              <span>{{ kicker(row) }}</span>
              <span v-if="row.source">{{ row.source }}</span>
              <span v-if="keptLabel(row.updatedAt || row.createdAt)">{{ keptLabel(row.updatedAt || row.createdAt) }}</span>
            </p>
            <h2 class="collection-card__title">{{ row.title }}</h2>
            <p v-if="row.why" class="collection-card__why">{{ row.why }}</p>
            <p class="collection-card__status">{{ row.statusLine }}</p>
            <span
              v-if="row.stage === 'plan' && row.stepsTotal"
              class="collection-card__meter"
              role="progressbar"
              :aria-valuenow="progressPercent(row.stepsDone, row.stepsTotal)"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-label="row.statusLine"
            >
              <span :style="{ width: `${progressPercent(row.stepsDone, row.stepsTotal)}%` }" />
            </span>
          </RouterLink>
          <button
            type="button"
            class="icon-btn collection-card__remove"
            :disabled="removingId === row.id"
            :aria-label="`Remove ${row.title || 'story'} from my ideas`"
            title="Remove from my ideas"
            @click="onRemove(row)"
          >
            <X class="ui-icon" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </template>
  </main>
</template>
