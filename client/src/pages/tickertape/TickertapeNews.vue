<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { fetchIndustryNews } from '../../services/news.service.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { storiesForFunds, storiesForHoldings } from '../../utils/mcpView.js';
import { safeHttpUrl } from '../../utils/safeUrl.js';

const route = useRoute();
const { profile, connected, model } = useShareMarket();
const { book, location } = useTickertapeBook();
const feed = ref([]);
const feedError = ref('');
const feedLoading = ref(false);

const symbol = computed(() => (book.value === 'shares' && typeof route.query.symbol === 'string' ? route.query.symbol : ''));
const fundId = computed(() => (book.value === 'funds' && typeof route.query.fund === 'string' ? route.query.fund : ''));
const fundName = computed(() => (model.value.funds || []).find((fund) => fund.id === fundId.value)?.name || '');
const fromTickertape = computed(() => {
  if (book.value === 'funds') return storiesForFunds(model.value.news, model.value.funds, fundId.value);
  const rows = model.value.news;
  if (!symbol.value) return rows;
  const needle = symbol.value.toUpperCase();
  return rows.filter((story) => story.title.toUpperCase().includes(needle));
});
const fromFeed = computed(() => (
  book.value === 'funds'
    ? storiesForFunds(feed.value, model.value.funds, fundId.value)
    : storiesForHoldings(feed.value, model.value.holdings, symbol.value)
));

async function loadFeed() {
  const named = book.value === 'funds' ? (model.value.funds || []).length : model.value.holdings.length;
  if (!connected.value || !named) {
    feed.value = [];
    return;
  }
  feedLoading.value = true;
  feedError.value = '';
  try {
    const data = await fetchIndustryNews({
      industry: 'Share Market',
      limit: 40,
      windowDays: 30,
      page: 1,
    });
    feed.value = data.results || data.items || [];
  } catch (err) {
    feedError.value = err.message || 'Could not load Share Market news.';
  } finally {
    feedLoading.value = false;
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
</script>

<template>
  <section v-if="!connected" class="account-card">
    <h2>News</h2>
    <p v-if="book === 'funds'">Connect {{ profile.title }} so this page can look for stories about your mutual funds.</p>
    <p v-else>Connect {{ profile.title }} so this page can look for stories about your shares.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <template v-else>
    <header class="mcp-page-head">
      <h2>News</h2>
      <p v-if="book === 'funds' && fundName">Stories that mention {{ fundName }}.</p>
      <p v-else-if="book === 'funds'">Stories that mention the mutual funds {{ profile.title }} sent.</p>
      <p v-else-if="symbol">Stories that mention {{ symbol }}.</p>
      <p v-else>Stories that mention the shares {{ profile.title }} sent.</p>
    </header>

    <section v-if="fromTickertape.length" class="mcp-stack" :aria-label="`Stories from ${profile.title}`">
      <article v-for="story in fromTickertape" :key="`${story.title}|${story.url}`" class="account-card">
        <p class="account-page__kicker">{{ story.source }}</p>
        <h3>
          <a v-if="safeHttpUrl(story.url)" :href="safeHttpUrl(story.url)" target="_blank" rel="noopener noreferrer">{{ story.title }}</a>
          <span v-else>{{ story.title }}</span>
        </h3>
        <p v-if="story.summary">{{ story.summary }}</p>
      </article>
    </section>

    <p v-if="feedError" class="account-notice form-error" role="alert">{{ feedError }}</p>
    <p v-else-if="feedLoading" class="mcp-note">Looking through Share Market news…</p>
    <section v-else-if="fromFeed.length" class="mcp-stack" aria-label="Share Market stories">
      <article v-for="story in fromFeed" :key="story.url || story.title" class="account-card">
        <p class="account-page__kicker">{{ story.source || 'Share Market' }}</p>
        <h3>
          <a v-if="safeHttpUrl(story.url)" :href="safeHttpUrl(story.url)" target="_blank" rel="noopener noreferrer">{{ story.title }}</a>
          <span v-else>{{ story.title }}</span>
        </h3>
      </article>
    </section>
    <section v-else-if="!fromTickertape.length" class="account-card">
      <h2>No matching story</h2>
      <p v-if="book === 'funds'">Nothing in the last 30 days of Share Market news names these mutual funds.</p>
      <p v-else>Nothing in the last 30 days of Share Market news names these holdings.</p>
    </section>
  </template>
</template>
