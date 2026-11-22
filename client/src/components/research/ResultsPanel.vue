<script setup>
import { computed, reactive } from 'vue';
import { isGitHubFinding } from '../../services/githubFinding.js';
import { safeHttpUrl } from '../../utils/safeUrl.js';
import FindingsSkeleton from './FindingsSkeleton.vue';
import NewsFilterBar from '../news/NewsFilterBar.vue';
import { badgeLabel, coverageLabel } from '../../services/newsBadges.js';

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
  'idea', 'feedback', 'dismiss', 'hide-source', 'select-country', 'page', 'retry', 'update:browse', 'reset-browse',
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

function vote(item, value, reason) {
  const key = item.id || item.url;
  votes[key] = reason || value;
  emit('feedback', {
    url: item.url,
    vote: value,
    reason: reason || undefined,
    itemId: item.id,
    signalType: item.signalType,
    industry: item.industry,
  });
}

function signalLabel(signal) {
  const labels = {
    launch: 'Launch',
    funding: 'Funding',
    approval: 'Approval',
    regulation: 'Regulation',
    pricing: 'Price',
    shortage: 'Shortage',
    research: 'Research',
    opinion: 'Opinion',
    fyi: 'FYI',
    stars: 'Stars',
    tool: 'Tool',
    tech: 'Tech',
  };
  return labels[signal] || '';
}

const WORTH_SIGNALS = new Set([
  'launch',
  'funding',
  'approval',
  'regulation',
  'pricing',
  'shortage',
  'stars',
  'tool',
  'tech',
]);

function worthIdea(item) {
  if (typeof item?.worthIdea === 'boolean') return item.worthIdea;
  if (isGitHubFinding(item)) return true;
  return WORTH_SIGNALS.has(String(item?.signalType || '').toLowerCase());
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

function whyLine(item) {
  return item.relevanceReason || item.whyIdea || item.why || item.description || '';
}

function articleDate(item) {
  if (item?.publishedLabel) return item.publishedLabel;
  if (!item?.publishedAt) return '';
  const parsed = new Date(item.publishedAt);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Distinct idea formats for this finding. The server picks the count from the news. */
function ideaCount(item) {
  const n = Number(item?.ideaCount);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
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
        <p v-if="ideaLimitReached && showIdeas" class="results-limit">
          Daily idea limit reached.
          <a :href="upgradeUrl">See plans</a>
        </p>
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
      <NewsFilterBar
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
          class="top-story"
          :class="{ 'top-story--lead': index === 0, 'result--return': isReturned(item) }"
          :data-finding-id="item.id != null && item.id !== '' ? String(item.id) : undefined"
          :data-finding-url="item.url || undefined"
        >
          <div class="result__meta">
            <span v-if="signalLabel(item.signalType)" class="signal-chip">{{ signalLabel(item.signalType) }}</span>
            <span
              v-for="badge in item.badges || []"
              :key="badge"
              class="impact-badge"
              :class="`impact-badge--${badge}`"
            >{{ badgeLabel(badge) }}</span>
            <time v-if="item.ageLabel || articleDate(item)" class="result__date" :datetime="item.publishedAt || undefined">{{ item.ageLabel || articleDate(item) }}</time>
          </div>
          <h4 class="top-story__title">
            <a v-if="safeHttpUrl(item.url)" :href="safeHttpUrl(item.url)" target="_blank" rel="noopener noreferrer">{{ item.title }}</a>
            <span v-else>{{ item.title }}</span>
          </h4>
          <p v-if="whyLine(item)" class="top-story__why">{{ whyLine(item) }}</p>
          <p class="top-story__source">
            <span v-if="item.host">{{ item.host }}</span>
            <span v-if="coverageLabel(item)"> · {{ coverageLabel(item) }}</span>
          </p>
          <div class="top-story__actions">
            <button
              v-if="showIdeas && worthIdea(item) && !ideaLimitReached"
              type="button"
              class="btn btn--primary"
              @click="emit('idea', item)"
            >{{ ideaButtonLabel }}</button>
            <a v-if="safeHttpUrl(item.url)" class="btn btn--ghost" :href="safeHttpUrl(item.url)" target="_blank" rel="noopener noreferrer">Open</a>
            <button
              v-if="allowDismiss"
              type="button"
              class="result__textbtn"
              @click="dismiss(item)"
            >Remove</button>
          </div>
        </li>
      </ol>
    </section>

    <ol v-if="showList" v-show="showResults || listStories.length" class="results" :start="listOffset + 1">
      <li
        v-for="(item, index) in listStories"
        :id="item.id ? `finding-${item.id}` : undefined"
        :key="item.url + index"
        class="result"
        :class="{ 'result--return': isReturned(item) }"
        :data-finding-id="item.id != null && item.id !== '' ? String(item.id) : undefined"
        :data-finding-url="item.url || undefined"
        :style="{ animationDelay: `${index * 45}ms` }"
      >
        <div class="result__body">
          <div class="result__meta">
            <time v-if="item.ageLabel || articleDate(item)" class="result__date" :datetime="item.publishedAt || undefined">{{ item.ageLabel || articleDate(item) }}</time>
            <span v-if="signalLabel(item.signalType)" class="signal-chip">{{ signalLabel(item.signalType) }}</span>
            <span
              v-for="badge in item.badges || []"
              :key="badge"
              class="impact-badge"
              :class="`impact-badge--${badge}`"
            >{{ badgeLabel(badge) }}</span>
            <span v-if="item.countryName" class="country-chip">{{ item.countryName }}</span>
            <span v-if="item.host" class="result__host">{{ item.host }}</span>
            <span v-if="coverageLabel(item)" class="result__coverage">{{ coverageLabel(item) }}</span>
            <span
              class="result__worth"
              :class="{ 'result__worth--quiet': !worthIdea(item) }"
            >{{ worthIdea(item) ? 'Worth an idea' : 'News only' }}</span>
            <button
              v-if="allowDismiss"
              type="button"
              class="result__dismiss"
              aria-label="Remove from list"
              title="Remove from list"
              @click="dismiss(item)"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                <path
                  d="M3.5 3.5l9 9m0-9l-9 9"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </div>
          <h3 class="result__title">
            <a v-if="safeHttpUrl(item.url)" :href="safeHttpUrl(item.url)" target="_blank" rel="noopener noreferrer">{{ item.title }}</a>
            <span v-else>{{ item.title }}</span>
          </h3>
          <p v-if="whyLine(item)" class="result__why">{{ whyLine(item) }}</p>
          <p v-if="item.sample" class="result__flag">Sample data</p>
          <p v-if="item.weakSignal" class="result__flag">Weak signal</p>
          <p v-if="item.trust" class="trust-badge">
            {{ item.trust.domainTier }} trust
            <span v-if="item.trust.https"> · HTTPS</span>
            <span v-if="item.trust.primarySource"> · primary</span>
          </p>
          <div class="result__actions">
            <button
              v-if="showIdeas && worthIdea(item) && !ideaLimitReached"
              type="button"
              class="btn btn--primary"
              @click="emit('idea', item)"
            >{{ ideaButtonLabel }}</button>
            <a v-if="safeHttpUrl(item.url)" class="btn btn--ghost" :href="safeHttpUrl(item.url)" target="_blank" rel="noopener noreferrer">Open</a>
            <button
              v-if="allowDismiss && (item.sourceId || item.id)"
              type="button"
              class="result__textbtn"
              @click="hideSource(item)"
            >Hide source</button>
            <span v-if="showIdeas && ideaCount(item)" class="result__idea-count">{{ ideaCount(item) }} {{ ideaCount(item) === 1 ? 'idea' : 'ideas' }}</span>
            <div class="result__votes" role="group" aria-label="Was this finding useful?">
              <span class="result__votes-label">Was this useful?</span>
              <button
                type="button"
                class="vote"
                :class="{ 'is-selected': votes[item.id || item.url] === 1 }"
                :aria-pressed="votes[item.id || item.url] === 1"
                @click="vote(item, 1)"
              >Yes</button>
              <button
                type="button"
                class="vote"
                :class="{ 'is-selected': votes[item.id || item.url] === -1 }"
                :aria-pressed="votes[item.id || item.url] === -1"
                @click="vote(item, -1)"
              >No</button>
              <button
                v-if="item.signalType"
                type="button"
                class="vote"
                :class="{ 'is-selected': votes[item.id || item.url] === 'not_relevant' }"
                :aria-pressed="votes[item.id || item.url] === 'not_relevant'"
                @click="vote(item, -1, 'not_relevant')"
              >Not my industry</button>
            </div>
          </div>
        </div>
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
