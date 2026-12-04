<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { fetchIndustryNews } from '../../services/news.service.js';
import { useTickertapeMcp } from '../../composables/useTickertapeMcp.js';
import { storiesForHoldings } from '../../utils/mcpView.js';
import { safeHttpUrl } from '../../utils/safeUrl.js';

const route = useRoute();
const { connected, model } = useTickertapeMcp();
const feed = ref([]);
const feedError = ref('');
const feedLoading = ref(false);

const symbol = computed(() => (typeof route.query.symbol === 'string' ? route.query.symbol : ''));
const fromTickertape = computed(() => {
  const rows = model.value.news;
  if (!symbol.value) return rows;
  const needle = symbol.value.toUpperCase();
  return rows.filter((story) => story.title.toUpperCase().includes(needle));
});
const fromFeed = computed(() => storiesForHoldings(feed.value, model.value.holdings, symbol.value));

async function loadFeed() {
  if (!connected.value || !model.value.holdings.length) {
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

onMounted(loadFeed);
watch(() => model.value.holdings.map((row) => row.symbol).join(','), loadFeed);
</script>

<template>
  <section v-if="!connected" class="account-card">
    <h2>News</h2>
    <p>Connect Tickertape so this page can look for stories about your shares.</p>
    <RouterLink class="btn btn--primary" :to="{ name: 'tickertape-mcp' }">Go to connect</RouterLink>
  </section>

  <template v-else>
    <header class="mcp-page-head">
      <h2>News</h2>
      <p v-if="symbol">Stories that mention {{ symbol }}.</p>
      <p v-else>Stories that mention the shares Tickertape sent.</p>
    </header>

    <section v-if="fromTickertape.length" class="mcp-stack" aria-label="Stories from Tickertape">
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
      <p>Nothing in the last 30 days of Share Market news names these holdings.</p>
    </section>
  </template>
</template>
