<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import { useAuth } from '../composables/useAuth.js';
import { useIdeaCollections } from '../composables/useIdeaCollections.js';
import { useUsage } from '../composables/useUsage.js';
import { MUST_KNOW_DEFAULTS, seeAllLocation, useMustKnow } from '../composables/useMustKnow.js';
import { ideaLocationFor } from '../services/newsIdeaLocation.js';
import { useUiStore } from '../stores/ui.store.js';
import FindingsSkeleton from '../components/research/FindingsSkeleton.vue';
import NewsCard from '../components/news/NewsCard.vue';
import NewsFilters from '../components/news/NewsFilters.vue';

const router = useRouter();
const ui = useUiStore();
const { isAuthenticated, openLoginPopup } = useAuth();
const shelf = useIdeaCollections();
const { ideaLimitReached, ideaButtonLabel } = useUsage();
const collectingUrl = ref('');
const {
  browse,
  selectedCategories,
  catalog,
  hero,
  sections,
  isLoading,
  error,
  load,
  setBrowse,
  setCategories,
  reset,
} = useMustKnow();

const firstLoad = computed(() => isLoading.value && !hero.value && sections.value.length === 0);
const windowLabel = computed(() => {
  const days = browse.value.windowDays;
  if (days === 1) return 'the last 24 hours';
  return `the last ${days} days`;
});
const nothingAtAll = computed(() => !isLoading.value && !error.value && !hero.value
  && sections.value.every((section) => !section.items?.length));

async function onIdea(item) {
  const location = await ideaLocationFor(item, item.industry || '');
  const go = () => router.push(location);
  if (!isAuthenticated.value) {
    openLoginPopup('', go, { storyTitle: item.title });
    return;
  }
  await go();
}

function onLimit() {
  ui.openLimit('idea');
}

function collectionIdFor(item) {
  return shelf.idFor(item?.url);
}

async function onCollect(item) {
  if (!item?.url) return;
  const go = async () => {
    collectingUrl.value = item.url;
    try {
      const result = await shelf.start(item);
      const id = result?.collection?.id;
      toast.success(result?.created === false ? 'Already in my ideas' : 'Collection started', {
        action: id
          ? { label: 'Open', onClick: () => router.push({ name: 'idea-collection', params: { id } }) }
          : undefined,
      });
    } catch (err) {
      toast.error(err.message || 'Could not start that collection.');
    } finally {
      collectingUrl.value = '';
    }
  };
  if (!isAuthenticated.value) {
    openLoginPopup('', go, { storyTitle: item.title, intent: 'collection' });
    return;
  }
  await go();
}

async function onUncollect({ collectionId }) {
  if (!collectionId) return;
  try {
    const previous = await shelf.remove(collectionId);
    toast('Removed from my ideas', {
      action: previous
        ? { label: 'Undo', onClick: () => shelf.start(previous).catch(() => {}) }
        : undefined,
    });
  } catch (err) {
    toast.error(err.message || 'Could not remove that story.');
  }
}

watch(isAuthenticated, (signedIn) => {
  if (signedIn) shelf.load().catch(() => {});
  else shelf.clear();
}, { immediate: true });
</script>

<template>
  <main class="page must-know-page">
    <header class="must-know__intro">
      <p class="industry-label">Must-know news</p>
      <h1 class="must-know__h">The stories that change things, ranked</h1>
      <p class="must-know__lede">
        Ranked by how widely each story is covered, how easily it turns into a business, and how much it matters,
        from {{ windowLabel }}.
      </p>
    </header>

    <NewsFilters
      :model-value="browse"
      :defaults="MUST_KNOW_DEFAULTS"
      :categories="catalog"
      :selected-categories="selectedCategories"
      :disabled="firstLoad"
      @update:model-value="setBrowse"
      @update:selected-categories="setCategories"
      @reset="reset"
    />

    <div v-if="error" class="empty empty--error" role="alert">
      <p class="empty__title">Must-know news did not load</p>
      <p>{{ error }}</p>
      <button type="button" class="btn btn--primary empty__retry" @click="load">Try again</button>
    </div>

    <template v-else>
      <div v-if="firstLoad" class="must-know__hero-skeleton">
        <FindingsSkeleton :rows="1" :show-head="false" />
      </div>
      <NewsCard
        v-else-if="hero"
        :item="hero"
        variant="lead"
        :heading-level="2"
        :eyebrow="`${hero.industry} · Story of the moment`"
        :idea-label="ideaButtonLabel"
        :limit-reached="ideaLimitReached"
        :collection-id="collectionIdFor(hero)"
        :collecting="collectingUrl === hero.url"
        @idea="onIdea"
        @limit="onLimit"
        @collect="onCollect"
        @uncollect="onUncollect"
      />

      <div v-if="nothingAtAll" class="empty">
        <p class="empty__title">Nothing matches these filters</p>
        <p>No story in {{ windowLabel }} passes these filters. Widen the time window or clear filters.</p>
        <button type="button" class="btn btn--ghost empty__retry" @click="reset">Clear filters</button>
      </div>

      <div class="must-know__sections" :aria-busy="isLoading">
        <template v-if="firstLoad">
          <section v-for="n in 3" :key="`sk-${n}`" class="must-know__section">
            <FindingsSkeleton :rows="2" />
          </section>
        </template>
        <section
          v-for="section in sections"
          v-else
          :key="section.category"
          class="must-know__section"
          :aria-labelledby="`mk-${section.category}`"
        >
          <div class="must-know__section-head">
            <h2 :id="`mk-${section.category}`" class="must-know__section-h">{{ section.category }}</h2>
            <RouterLink class="result__textbtn must-know__see-all" :to="seeAllLocation(section.category, browse)">
              See all {{ section.total ? `(${section.total})` : '' }}
            </RouterLink>
          </div>
          <div v-if="section.items?.length" class="must-know__cards">
            <NewsCard
              v-for="item in section.items"
              :key="item.id || item.url"
              :item="item"
              variant="compact"
              :show-country="false"
              idea-label="Get an idea"
              :limit-reached="ideaLimitReached"
              :collection-id="collectionIdFor(item)"
              :collecting="collectingUrl === item.url"
              @idea="onIdea"
              @limit="onLimit"
              @collect="onCollect"
              @uncollect="onUncollect"
            />
          </div>
          <p v-else-if="hero && hero.industry === section.category" class="must-know__empty">
            The story at the top is the only {{ section.category }} match in {{ windowLabel }}.
          </p>
          <p v-else class="must-know__empty">No {{ section.category }} stories match in {{ windowLabel }}.</p>
        </section>
      </div>
    </template>
  </main>
</template>
