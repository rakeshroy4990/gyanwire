<script setup>
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { usePortfolioReference } from '../../composables/usePortfolioReference.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { buildBookFacts } from '../../services/portfolio/bookFacts.js';
import { downloadExDividendCalendar } from '../../services/portfolio/exDividendCalendar.js';
import { lessonsFor } from '../../services/portfolio/lessons.js';

const route = useRoute();
const { profile, connected, ready, model } = useShareMarket();
const { rupees } = useRupeePrivacy();
const { book, location } = useTickertapeBook();
const { reference } = usePortfolioReference();

const facts = computed(() => buildBookFacts({
  book: book.value,
  rows: book.value === 'funds' ? (model.value.funds || []) : (model.value.holdings || []),
  dividendYields: reference.value?.dividendYields || {},
  dividends: reference.value?.dividends || {},
  dividendPerShare: reference.value?.dividendPerShare || {},
}));

const focus = computed(() => {
  if (book.value === 'funds') return typeof route.query.fund === 'string' ? route.query.fund : '';
  return typeof route.query.symbol === 'string' ? route.query.symbol.toUpperCase() : '';
});

const lessons = computed(() => {
  const rows = lessonsFor(facts.value, { events: reference.value?.events || [] });
  if (!focus.value) return rows;
  return [...rows].sort((a, b) => {
    const aHit = book.value === 'funds' ? a.id === focus.value : a.symbol.toUpperCase() === focus.value;
    const bHit = book.value === 'funds' ? b.id === focus.value : b.symbol.toUpperCase() === focus.value;
    return Number(bHit) - Number(aHit);
  });
});

function stepTo(lesson) {
  if (lesson.step === 'news') {
    const query = book.value === 'funds' ? { fund: lesson.id } : { symbol: lesson.symbol };
    return location({ name: profile.value.routes.news, query });
  }
  return location({ name: profile.value.routes.holdings });
}
</script>

<template>
  <section v-if="ready && !connected" class="account-card">
    <h2>Learn</h2>
    <p v-if="book === 'funds'">Connect {{ profile.title }}. The next steps are based on the mutual funds that come back.</p>
    <p v-else>Connect {{ profile.title }}. The next steps are based on the shares that come back.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <section v-else-if="ready && !lessons.length" class="account-card">
    <h2>Learn</h2>
    <p>{{ profile.title }} has not sent a {{ book === 'funds' ? 'mutual fund' : 'share' }} we can explain yet.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.holdings })">Open holdings</RouterLink>
  </section>

  <section v-else-if="ready" class="mcp-stack" aria-label="Lessons from your book">
    <article v-for="lesson in lessons" :key="lesson.id" class="account-card">
      <p class="account-page__kicker">{{ book === 'funds' ? 'Fund' : lesson.symbol }}</p>
      <h2>{{ lesson.title }}</h2>
      <p>{{ rupees(lesson.body) }}</p>
      <RouterLink v-if="book === 'shares' && lesson.symbol" :to="location({name: profile.routes.deepAnalysis, query: {symbol: lesson.symbol}})">Review data and risks in Deep Analysis</RouterLink>
      <button
        v-if="lesson.step === 'calendar'"
        type="button"
        class="btn btn--primary"
        @click="downloadExDividendCalendar(lesson.event)"
      >
        {{ lesson.stepLabel }}
      </button>
      <RouterLink v-else class="btn btn--primary" :to="stepTo(lesson)">{{ lesson.stepLabel }}</RouterLink>
    </article>
  </section>
</template>
