<script setup>
import { nextTick, onActivated, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuth } from '../../composables/useAuth.js';
import { useResearch } from '../../composables/useResearch.js';
import { useProduct } from '../../composables/useProduct.js';
import { rememberIdeaSource } from '../../services/ideaSource.js';
import {
  clearResearchReturn,
  findingElement,
  loadResearchReturn,
  rememberResearchReturn,
} from '../../services/researchWorkspace.js';
import ResearchPanel from './ResearchPanel.vue';
import ResultsPanel from './ResultsPanel.vue';

const router = useRouter();
const { isAuthenticated, greetingName, openLoginPopup } = useAuth();
const product = useProduct();
const claim = ref('');
const returnKey = ref('');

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

async function ideaLocation(item) {
  const scopedIndustry = scopedIndustryFor(item);
  const payload = {
    url: item.url || '',
    title: item.title || '',
    description: item.description || item.why || '',
    industry: scopedIndustry,
    ideaCount: item.ideaCount,
    signalType: item.signalType || '',
    whyIdea: item.whyIdea || '',
    source: item.source || '',
    newsId: item.id || '',
  };
  const src = await rememberIdeaSource(payload);
  if (!item.id) {
    return {
      name: 'idea',
      query: src ? { src } : {
        url: payload.url,
        title: payload.title,
        description: payload.description.slice(0, 1500),
        industry: scopedIndustry,
        ideaCount: item.ideaCount ? String(item.ideaCount) : '',
      },
    };
  }
  return {
    name: 'news-ideas',
    params: { id: item.id },
    query: {
      ...(src ? { src } : {}),
      ...(payload.title ? { title: payload.title } : {}),
      ...(payload.url ? { url: payload.url } : {}),
    },
  };
}

async function onIdea(item) {
  if (!item) return;
  const location = await ideaLocation(item);
  const go = () => {
    rememberResearchReturn(item, window.scrollY);
    return router.push(location);
  };
  if (!isAuthenticated.value) {
    openLoginPopup('', go);
    return;
  }
  await go();
}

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
      @update:thoughts="thoughts = $event"
      @select-industry="selectIndustry"
      @select-sub="selectSub"
      @search="runSearch"
      @clear="clearForm"
      @idea="onIdea"
      @feedback="onFeedback"
      @claim="onClaim"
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
      show-ideas
      allow-dismiss
      @idea="onIdea"
      @feedback="onFeedback"
      @dismiss="dismissBrowseItem"
      @hide-source="hideBrowseSource"
      @select-country="selectCountry"
      @page="goBrowsePage"
      @retry="reloadFeed"
    />
    </ResearchPanel>
    <p v-if="claim" class="disclaimer">Claim check: {{ claim }}</p>
  </main>
</template>
