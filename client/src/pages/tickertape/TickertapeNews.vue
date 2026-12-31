<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { usePortfolioReference } from '../../composables/usePortfolioReference.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { buildBookFacts } from '../../services/portfolio/bookFacts.js';
import { downloadExDividendCalendar } from '../../services/portfolio/exDividendCalendar.js';
import { percentText } from '../../services/portfolio/metrics.js';
import { newsCards } from '../../services/portfolio/newsCards.js';
import { fetchIndustryNews } from '../../services/news.service.js';
import { storiesForFunds, storiesForHoldings } from '../../utils/mcpView.js';
import { safeHttpUrl } from '../../utils/safeUrl.js';

const KINDS = {
  dividend: 'Dividend',
  results: 'Results',
  order: 'Order',
  other: 'Story',
};

const route = useRoute();
const { profile, connected, ready, model } = useShareMarket();
const { book, location } = useTickertapeBook();
const { reference } = usePortfolioReference();
const feed = ref([]);
const feedError = ref('');
const feedLoading = ref(false);

const symbol = computed(() => (book.value === 'shares' && typeof route.query.symbol === 'string' ? route.query.symbol : ''));
const fundId = computed(() => (book.value === 'funds' && typeof route.query.fund === 'string' ? route.query.fund : ''));
const fundName = computed(() => (model.value.funds || []).find((fund) => fund.id === fundId.value)?.name || '');

const facts = computed(() => buildBookFacts({
  book: book.value,
  rows: book.value === 'funds' ? (model.value.funds || []) : (model.value.holdings || []),
  dividendYields: reference.value?.dividendYields || {},
  dividends: reference.value?.dividends || {},
  dividendPerShare: reference.value?.dividendPerShare || {},
}));

const fromTickertape = computed(() => {
  if (book.value === 'funds') return storiesForFunds(model.value.news, model.value.funds, fundId.value);
  const rows = model.value.news;
  if (!symbol.value) return storiesForHoldings(rows, model.value.holdings);
  return storiesForHoldings(rows, model.value.holdings, symbol.value);
});

const fromFeed = computed(() => (
  book.value === 'funds'
    ? storiesForFunds(feed.value, model.value.funds, fundId.value)
    : storiesForHoldings(feed.value, model.value.holdings, symbol.value)
));

const cards = computed(() => {
  const seen = new Set();
  const stories = [...fromTickertape.value, ...fromFeed.value].filter((story) => {
    const key = `${story.url || ''}|${story.title || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return newsCards(stories, facts.value, reference.value?.events || []).sort((a,b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
});

const largest = computed(() => facts.value.rows[0] || null);

function learnTo(row) {
  if (!row) return location({ name: profile.value.routes.learn });
  const query = book.value === 'funds' ? { fund: row.id } : { symbol: row.symbol || row.id };
  return location({ name: profile.value.routes.learn, query });
}

function share(weight) {
  return percentText(weight);
}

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
  <section v-if="ready && !connected" class="account-card">
    <h2>News</h2>
    <p v-if="book === 'funds'">Connect {{ profile.title }} so this page can look for stories about your mutual funds.</p>
    <p v-else>Connect {{ profile.title }} so this page can look for stories about your shares.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <template v-else-if="ready">
    <header class="mcp-page-head">
      <h2>News</h2>
      <p v-if="book === 'funds' && fundName">Stories that mention {{ fundName }}.</p>
      <p v-else-if="book === 'funds'">Stories that mention the mutual funds {{ profile.title }} sent.</p>
      <p v-else-if="symbol">Stories that mention {{ symbol }}.</p>
      <p v-else>Stories that mention the shares {{ profile.title }} sent, and what each one means for that holding.</p>
    </header>

    <p v-if="feedError" class="account-notice form-error" role="alert">{{ feedError }}</p>
    <p v-else-if="feedLoading && !cards.length" class="mcp-note">Looking through Share Market news…</p>

    <section v-if="cards.length" class="mcp-stack" aria-label="Stories about your holdings">
      <article v-for="card in cards" :key="`${card.title}|${card.url}`" class="account-card">
        <p class="account-page__kicker">
          {{ card.source || 'Share Market' }} · {{ card.publishedAt ? String(card.publishedAt).slice(0,10) : 'Publication date unavailable' }}
          <template v-if="card.kind !== 'other'"> · {{ KINDS[card.kind] }}</template>
        </p>
        <h3>
          <a v-if="safeHttpUrl(card.url)" :href="safeHttpUrl(card.url)" target="_blank" rel="noopener noreferrer">{{ card.title }}</a>
          <span v-else>{{ card.title }}</span>
        </h3>
        <p v-if="card.holding">
          {{ card.holding }}
          <template v-if="card.weight != null"> · {{ share(card.weight) }} of this book</template>
        </p>
        <p v-if="card.summary">{{ card.summary }}</p>
        <RouterLink v-if="book === 'shares' && card.holding" :to="location({name: profile.routes.deepAnalysis, query: {symbol: card.holding}})">Check business and position impact</RouterLink>
        <button
          v-if="card.step === 'calendar'"
          type="button"
          class="btn btn--primary"
          @click="downloadExDividendCalendar(card.event)"
        >
          {{ card.stepLabel }}
        </button>
        <RouterLink v-else class="btn btn--primary" :to="learnTo({ id: card.holdingId, symbol: card.holding })">
          {{ card.stepLabel }}
        </RouterLink>
      </article>
    </section>

    <section v-else-if="!feedLoading" class="account-card">
      <h2>No matching story</h2>
      <p>No matching story was returned by the available feeds. This does not mean there has been no relevant news.</p>
      <RouterLink v-if="largest" class="btn btn--primary" :to="learnTo(largest)">
        Open Learn for {{ largest.symbol || largest.name }}
      </RouterLink>
    </section>
  </template>
</template>
