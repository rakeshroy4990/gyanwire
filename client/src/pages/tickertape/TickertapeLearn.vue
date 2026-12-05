<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { fetchIndustryNews } from '../../services/news.service.js';
import { fundsWithArticles, holdingsPage, learnFundSteps, learnSteps, symbolsWithArticles } from '../../utils/mcpView.js';

const { profile, connected, model } = useShareMarket();
const { book, location } = useTickertapeBook();
const links = computed(() => ({
  holdings: profile.value.routes.holdings,
  news: profile.value.routes.news,
  source: profile.value.title,
}));
const steps = computed(() => (
  book.value === 'funds'
    ? learnFundSteps(model.value.funds, links.value)
    : learnSteps(model.value.holdings, links.value)
));
const page = ref(1);
const view = computed(() => holdingsPage(steps.value, page.value));
const listed = computed(() => steps.value.some((step) => step.symbol || step.id));
const feed = ref([]);
const feedError = ref('');
const feedLoading = ref(false);
const storyKeys = computed(() => (
  book.value === 'funds'
    ? fundsWithArticles(model.value.funds, { accountNews: model.value.news, feed: feed.value })
    : symbolsWithArticles(model.value.holdings, { accountNews: model.value.news, feed: feed.value })
));

function stepKey(step) {
  return book.value === 'funds' ? step.id : step.symbol;
}

function nextStep(step) {
  if (storyKeys.value.has(stepKey(step))) return step.title;
  if (feedLoading.value) return 'Checking for a new story';
  if (feedError.value) return 'Could not check for a story';
  return 'No new story yet';
}

let feedAbort = null;
let feedRequest = 0;

watch(view, (next) => {
  if (page.value !== next.page) page.value = next.page;
});

watch(book, () => {
  page.value = 1;
});

async function loadFeed() {
  const requestId = ++feedRequest;
  feedAbort?.abort();
  const controller = new AbortController();
  feedAbort = controller;
  feed.value = [];
  feedError.value = '';
  if (!connected.value || !listed.value) {
    feedLoading.value = false;
    return;
  }
  feedLoading.value = true;
  try {
    const data = await fetchIndustryNews({
      industry: 'Share Market',
      limit: 40,
      windowDays: 30,
      page: 1,
      signal: controller.signal,
      onItem(item) {
        if (requestId !== feedRequest || !item) return;
        feed.value = [...feed.value, item];
      },
    });
    if (requestId !== feedRequest) return;
    const rows = data?.results || data?.items;
    if (Array.isArray(rows) && rows.length && !feed.value.length) feed.value = rows;
  } catch (err) {
    if (requestId !== feedRequest || err?.name === 'AbortError') return;
    feedError.value = err.message || 'Could not check for new stories.';
  } finally {
    if (requestId === feedRequest) feedLoading.value = false;
  }
}

watch(
  () => [
    connected.value,
    book.value,
    book.value === 'funds'
      ? (model.value.funds || []).map((fund) => fund.id).join(',')
      : model.value.holdings.map((row) => row.symbol).join(','),
  ],
  loadFeed,
  { immediate: true },
);

onBeforeUnmount(() => {
  feedRequest += 1;
  feedAbort?.abort();
});
</script>

<template>
  <section v-if="!connected" class="account-card">
    <h2>Learn</h2>
    <p v-if="book === 'funds'">Connect {{ profile.title }}. The next steps are based on the mutual funds that come back.</p>
    <p v-else>Connect {{ profile.title }}. The next steps are based on the shares that come back.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <section v-else-if="!listed" class="account-card">
    <h2>Learn</h2>
    <p>{{ steps[0].detail }}</p>
    <RouterLink class="btn btn--primary" :to="location(steps[0].to)">Open holdings</RouterLink>
  </section>

  <section v-else class="mcp-holdings" aria-label="Learning steps">
    <p v-if="feedError" class="account-notice form-error" role="alert">{{ feedError }}</p>
    <p v-else-if="feedLoading" class="mcp-note">Looking for a new story on each {{ book === 'funds' ? 'mutual fund' : 'share' }}…</p>
    <div class="mcp-holdings__scroll">
      <table class="mcp-table">
        <caption class="sr-only">
          Next step for each {{ book === 'funds' ? 'mutual fund' : 'symbol' }}, {{ view.from }}–{{ view.to }} of {{ view.total }}
        </caption>
        <thead>
          <tr>
            <th scope="col">{{ book === 'funds' ? 'Fund' : 'Symbol' }}</th>
            <th scope="col">Next step</th>
            <th scope="col"><span class="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="step in view.rows" :key="stepKey(step)">
            <th scope="row">{{ book === 'funds' ? step.name : step.symbol }}</th>
            <td class="name">{{ nextStep(step) }}</td>
            <td>
              <RouterLink v-if="storyKeys.has(stepKey(step))" :to="location(step.to)">News</RouterLink>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <nav v-if="view.pages > 1" class="results-pager" aria-label="Learning pages">
      <button type="button" class="btn btn--ghost" :disabled="view.page <= 1" @click="page = view.page - 1">
        Previous
      </button>
      <p class="results-pager__status">{{ view.from }}–{{ view.to }} of {{ view.total }}</p>
      <button type="button" class="btn btn--ghost" :disabled="view.page >= view.pages" @click="page = view.page + 1">
        Next
      </button>
    </nav>
  </section>
</template>
