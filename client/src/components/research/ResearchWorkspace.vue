<script setup>
import { nextTick, onActivated, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuth } from '../../composables/useAuth.js';
import { useResearch } from '../../composables/useResearch.js';
import { useProduct } from '../../composables/useProduct.js';
import { ideaLocationFor } from '../../services/newsIdeaLocation.js';
import { useIdeaCollections } from '../../composables/useIdeaCollections.js';
import { toast } from 'vue-sonner';
import {
  clearResearchReturn,
  findingElement,
  loadResearchReturn,
  rememberResearchReturn,
} from '../../services/researchWorkspace.js';
import ResearchPanel from './ResearchPanel.vue';
import ResultsPanel from './ResultsPanel.vue';
import { useUiStore } from '../../stores/ui.store.js';

const router = useRouter();
const ui = useUiStore();
const { isAuthenticated, greetingName, openLoginPopup } = useAuth();
const product = useProduct();
const shelf = useIdeaCollections();
const claim = ref('');
const returnKey = ref('');
const collectingUrl = ref('');

const {
  catalog,
  industry,
  subcategory,
  thoughts,
  formError,
  isLoading,
  thread,
  hasThread,
  browseResults,
  browseSub,
  browseFreshness,
  browseNote,
  browseCountries,
  browsePage,
  browseTotal,
  browseTotalPages,
  browseHasMore,
  browseFailed,
  country,
  showBrowseResults,
  emptyMessage,
  showEmpty,
  subs,
  queryPreview,
  selectIndustry,
  selectSub,
  selectCountry,
  browseOptions,
  setBrowseOptions,
  resetBrowseOptions,
  goBrowsePage,
  reloadFeed,
  dismissBrowseItem,
  hideBrowseSource,
  runSearch,
  clearForm,
  searchesLeftLabel,
  ideaLimitReached,
  ideaButtonLabel,
  limitReached,
  limitMessage,
  upgradeUrl,
} = useResearch();

function restoreFindingPosition() {
  const target = loadResearchReturn();
  if (!target) return;
  returnKey.value = target.id || target.url;
  nextTick(() => {
    requestAnimationFrame(() => {
      const el = findingElement(target);
      if (el) el.scrollIntoView({ block: 'center' });
      else if (target.scrollY) window.scrollTo({ top: target.scrollY, left: 0 });
      clearResearchReturn();
    });
  });
}

onMounted(restoreFindingPosition);
onActivated(restoreFindingPosition);

watch([industry, subcategory], () => {
  returnKey.value = '';
});

function scopedIndustryFor(item) {
  return industry.value && industry.value !== 'All'
    ? industry.value
    : (item?.industry || '');
}

async function onIdea(item) {
  if (!item) return;
  const location = await ideaLocationFor(item, scopedIndustryFor(item));
  const go = () => {
    rememberResearchReturn(item, window.scrollY);
    return router.push(location);
  };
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

watch(limitReached, (reached) => {
  if (reached) ui.openLimit('search', { message: limitMessage.value });
});

async function onFeedback(body) {
  if (body?.signalType) {
    await product.newsFeedback(body);
    return;
  }
  await product.feedback(body);
}

async function onClaim(sentence) {
  try {
    const data = await product.claim(sentence);
    claim.value = data?.stance || '';
  } catch (err) {
    claim.value = err.message;
  }
}
</script>

<template>
  <main class="page">
    <ResearchPanel
      :greeting-name="isAuthenticated ? greetingName : ''"
      :catalog="catalog"
      :industry="industry"
      :subcategory="subcategory"
      :subs="subs"
      :thoughts="thoughts"
      :query-preview="queryPreview"
      :form-error="formError"
      :is-loading="isLoading"
      :thread="thread"
      :has-thread="hasThread"
      :searches-left-label="searchesLeftLabel"
      :idea-limit-reached="ideaLimitReached"
      :idea-button-label="ideaButtonLabel"
      :limit-reached="limitReached"
      :limit-message="limitMessage"
      :upgrade-url="upgradeUrl"
      :return-key="returnKey"
      :collection-id-for="collectionIdFor"
      :collecting-url="collectingUrl"
      @update:thoughts="thoughts = $event"
      @select-industry="selectIndustry"
      @select-sub="selectSub"
      @search="runSearch"
      @clear="clearForm"
      @idea="onIdea"
      @limit="onLimit"
      @feedback="onFeedback"
      @claim="onClaim"
      @collect="onCollect"
      @uncollect="onUncollect"
    >
    <ResultsPanel
      v-if="!hasThread"
      :results="browseResults"
      :results-sub="browseSub"
      :freshness="browseFreshness"
      :note="browseNote"
      :countries="browseCountries"
      :country="country"
      :page="browsePage"
      :total="browseTotal"
      :total-pages="browseTotalPages"
      :has-more="browseHasMore"
      :empty-message="emptyMessage"
      :failed="browseFailed"
      :show-empty="showEmpty && !isLoading"
      :show-results="showBrowseResults"
      :is-loading="isLoading && !hasThread"
      :return-key="returnKey"
      :idea-limit-reached="ideaLimitReached"
      :idea-button-label="ideaButtonLabel"
      :upgrade-url="upgradeUrl"
      :browse="browseOptions"
      :is-authenticated="isAuthenticated"
      :collection-id-for="collectionIdFor"
      :collecting-url="collectingUrl"
      show-ideas
      :allow-dismiss="isAuthenticated"
      @update:browse="setBrowseOptions"
      @reset-browse="resetBrowseOptions"
      @idea="onIdea"
      @limit="onLimit"
      @feedback="onFeedback"
      @dismiss="dismissBrowseItem"
      @hide-source="hideBrowseSource"
      @select-country="selectCountry"
      @page="goBrowsePage"
      @retry="reloadFeed"
      @collect="onCollect"
      @uncollect="onUncollect"
    />
    </ResearchPanel>
    <p v-if="claim" class="disclaimer">Claim check: {{ claim }}</p>
  </main>
</template>
