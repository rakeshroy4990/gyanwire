<script setup>
import { computed, reactive } from 'vue';
import FindingsSkeleton from './FindingsSkeleton.vue';
import NewsFilters from '../news/NewsFilters.vue';
import NewsCard from '../news/NewsCard.vue';

const TOP_STRIP_SIZE = 3;

const props = defineProps({
  results: { type: Array, default: () => [] },
  resultsSub: { type: String, default: '' },
  emptyMessage: { type: String, default: 'Stories worth an idea show up here.' },
  failed: { type: Boolean, default: false },
  showEmpty: { type: Boolean, default: true },
  showResults: { type: Boolean, default: false },
  isLoading: { type: Boolean, default: false },
  /** Compact findings block used inside a chat turn. */
  embedded: { type: Boolean, default: false },
  heading: { type: String, default: "Today's news" },
  showIdeas: { type: Boolean, default: false },
  allowDismiss: { type: Boolean, default: false },
  freshness: { type: String, default: '' },
  note: { type: String, default: '' },
  returnKey: { type: String, default: '' },
  countries: { type: Array, default: () => [] },
  country: { type: String, default: null },
  page: { type: Number, default: 1 },
  totalPages: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  hasMore: { type: Boolean, default: false },
  ideaLimitReached: { type: Boolean, default: false },
  ideaButtonLabel: { type: String, default: 'Get an idea' },
  upgradeUrl: { type: String, default: '/pricing' },
  /** Browse sort and filters. Null hides the filter bar (chat findings). */
  browse: { type: Object, default: null },
});

const emit = defineEmits([
  'idea', 'limit', 'feedback', 'dismiss', 'hide-source', 'select-country', 'page', 'retry', 'update:browse', 'reset-browse',
]);

/** Page 1 of the Top sort leads with the strongest stories in a larger strip. */
const showTopStrip = computed(() => !props.embedded
  && props.browse?.sort === 'top'
  && props.page === 1
  && props.results.length > TOP_STRIP_SIZE);
const topStories = computed(() => (showTopStrip.value ? props.results.slice(0, TOP_STRIP_SIZE) : []));
const listStories = computed(() => (showTopStrip.value ? props.results.slice(TOP_STRIP_SIZE) : props.results));
const listOffset = computed(() => (showTopStrip.value ? TOP_STRIP_SIZE : 0));
/** Not loading the first card and not showing the empty state. */
const showList = computed(() => !(props.isLoading && props.results.length === 0)
  && !(props.showEmpty && props.freshness !== 'warming_up'));

const feedFailed = computed(() => props.failed || /fail|fetch|network|unable|timed out|unavailable/i.test(String(props.emptyMessage || '')));
const emptyCopy = computed(() => {
  const message = String(props.emptyMessage || '');
  if (/failed to fetch/i.test(message)) {
    return 'The news feed did not respond. Try again in a moment.';
  }
  return message;
});
const votes = reactive({});

function onFeedback(payload) {
  const key = payload.itemId || payload.url;
  votes[key] = payload.reason || payload.vote;
  emit('feedback', payload);
}

function freshnessText(value) {
  if (value === 'warming_up') return 'Fetching the latest news…';
  if (value === 'fresh') return "Showing today's news first, then widening the window.";
  if (value === 'last 30 days') {
    return props.browse && props.browse.sort !== 'newest'
      ? 'Showing the strongest news from the last 30 days.'
      : 'Showing news from the last 30 days, newest first.';
  }
  if (value === 'last 7 days') return 'Showing the last 7 days; older coverage loads next.';
  if (value === 'older — few recent items') return 'Few recent items — showing older coverage.';
  return '';
}

function goPage(next) {
  if (next < 1) return;
  if (props.totalPages && next > props.totalPages) return;
  emit('page', next);
}

function dismiss(item) {
  emit('dismiss', item);
}

function hideSource(item) {
  emit('hide-source', item);
}

function isReturned(item) {
  const key = props.returnKey;
  if (!key) return false;
  return String(item?.id || '') === key || item?.url === key;
}
</script>

<template>
  <section
    class="results-section"
    :class="{ 'results-section--embedded': embedded }"
    :aria-labelledby="embedded ? undefined : 'resultsTitle'"
  >
    <div v-if="!embedded || !isLoading || results.length" class="results-section__head">
      <div class="results-section__titleline">
        <h2 :id="embedded ? undefined : 'resultsTitle'" class="results-section__h">
          {{ heading }}
        </h2>
        <p v-if="resultsSub" class="results-sub">{{ resultsSub }}</p>
      </div>
      <div v-if="!embedded && countries.length" class="findings-countries">
        <div class="industry-label" id="country-filters-label">Country</div>
        <div
          class="topics topics--subs"
          role="group"
          aria-labelledby="country-filters-label"
        >
          <button
            type="button"
            class="category"
            :class="{ 'is-active': !country }"
            :aria-pressed="!country"
            @click="emit('select-country', null)"
          >
            All
          </button>
          <button
            v-for="item in countries"
            :key="item.code"
            type="button"
            class="category"
            :class="{ 'is-active': country === item.code }"
            :aria-pressed="country === item.code"
            @click="emit('select-country', item.code)"
          >
            {{ item.name }}
          </button>
        </div>
      </div>
      <NewsFilters
        v-if="!embedded && browse"
        :model-value="browse"
        :disabled="isLoading && results.length === 0"
        @update:model-value="emit('update:browse', $event)"
        @reset="emit('reset-browse')"
      />
      <p v-if="freshnessText(freshness) && !resultsSub" class="results-banner">{{ freshnessText(freshness) }}</p>
      <p v-else-if="note && !resultsSub" class="results-banner">{{ note }}</p>
    </div>

    <FindingsSkeleton
      v-if="isLoading && results.length === 0"
      :embedded="embedded"
      :rows="embedded ? 3 : 5"
      :show-head="embedded"
    />

    <!-- warming_up status is the banner only — avoid "Nothing here yet" + duplicate fetch copy -->
    <div
      v-else-if="showEmpty && freshness !== 'warming_up'"
      class="empty"
      :class="{ 'empty--embedded': embedded, 'empty--error': feedFailed }"
    >
      <p v-if="!embedded" class="empty__title">{{ feedFailed ? 'Stories did not load' : 'Nothing in this view' }}</p>
      <p>{{ emptyCopy }}</p>
      <button
        v-if="feedFailed && !embedded"
        type="button"
        class="btn btn--primary empty__retry"
        @click="emit('retry')"
      >
        Try again
      </button>
    </div>

    <section
      v-if="showList && topStories.length"
      class="top-stories"
      aria-labelledby="topStoriesTitle"
    >
      <h3 id="topStoriesTitle" class="top-stories__h">Top stories</h3>
      <ol class="top-stories__list">
        <li
          v-for="(item, index) in topStories"
          :id="item.id ? `finding-${item.id}` : undefined"
          :key="`top-${item.url}-${index}`"
          class="top-stories__item"
          :data-finding-id="item.id != null && item.id !== '' ? String(item.id) : undefined"
          :data-finding-url="item.url || undefined"
        >
          <NewsCard
            :item="item"
            :variant="index === 0 ? 'lead' : 'top'"
            :heading-level="4"
            :show-idea="showIdeas"
            :idea-label="ideaButtonLabel"
            :limit-reached="ideaLimitReached"
            :allow-dismiss="allowDismiss"
            :returned="isReturned(item)"
            @idea="emit('idea', $event)"
            @limit="emit('limit', $event)"
            @dismiss="dismiss"
            @hide-source="hideSource"
          />
        </li>
      </ol>
    </section>

    <ol v-if="showList" v-show="showResults || listStories.length" class="results" :start="listOffset + 1">
      <li
        v-for="(item, index) in listStories"
        :id="item.id ? `finding-${item.id}` : undefined"
        :key="item.url + index"
        class="results__item"
        :data-finding-id="item.id != null && item.id !== '' ? String(item.id) : undefined"
        :data-finding-url="item.url || undefined"
        :style="{ animationDelay: `${Math.min(index, 8) * 40}ms` }"
      >
        <NewsCard
          :item="item"
          :variant="embedded ? 'compact' : 'list'"
          :show-idea="showIdeas"
          :idea-label="ideaButtonLabel"
          :limit-reached="ideaLimitReached"
          :allow-dismiss="allowDismiss"
          :allow-feedback="!embedded"
          :vote="votes[item.id || item.url] ?? null"
          :returned="isReturned(item)"
          @idea="emit('idea', $event)"
          @limit="emit('limit', $event)"
          @dismiss="dismiss"
          @hide-source="hideSource"
          @feedback="onFeedback"
        />
      </li>
    </ol>
    <FindingsSkeleton
      v-if="isLoading && results.length"
      :embedded="embedded"
      :rows="1"
      :show-head="false"
    />

    <nav
      v-if="!embedded && !isLoading && results.length && totalPages > 1"
      class="results-pager"
      aria-label="News pages"
    >
      <button
        type="button"
        class="btn btn--ghost"
        :disabled="page <= 1"
        @click="goPage(page - 1)"
      >
        Previous
      </button>
      <p class="results-pager__status">Page {{ page }} of {{ totalPages }}</p>
      <button
        type="button"
        class="btn btn--ghost"
        :disabled="page >= totalPages && !hasMore"
        @click="goPage(page + 1)"
      >
        Next
      </button>
    </nav>
  </section>
</template>
