<script setup>
import { Eye, EyeOff } from '@lucide/vue';
import { computed, onMounted, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import AppDialog from '../../components/ui/AppDialog.vue';
import PageSkeleton from '../../components/ui/PageSkeleton.vue';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { RUPEE_MASK } from '../../utils/rupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { overviewPanel, overviewPanels } from '../../utils/overviewPanels.js';

const route = useRoute();
const router = useRouter();
const { book, location, select } = useTickertapeBook();
const { hidden: valuesHidden, toggle: toggleValues } = useRupeePrivacy();
const {
  profile,
  connected,
  saved,
  savedAt,
  error,
  connectError,
  dismissConnectError,
  notice,
  loading,
  busy,
  load,
  refresh,
} = useShareMarket();
const connectOpen = computed({
  get: () => Boolean(connectError.value),
  set: (open) => {
    if (!open) dismissConnectError();
  },
});

const savedWhen = computed(() => {
  const date = new Date(savedAt.value);
  if (Number.isNaN(date.getTime())) return savedAt.value;
  return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
});

const links = computed(() => [
  { name: profile.value.routes.overview, label: 'Overview' },
  { name: profile.value.routes.holdings, label: 'Holdings' },
  { name: profile.value.routes.learn, label: 'Learn' },
  { name: profile.value.routes.news, label: 'News' },
]);
const onOverview = computed(() => route.name === profile.value.routes.overview);
const panels = computed(() => overviewPanels(book.value));
const panel = computed(() => overviewPanel(route.query, book.value));
const showHeaderStatus = computed(() => !(onOverview.value && panel.value === 'summary'));
/** Summary owns the page <h1> ("Portfolio health"); demote the broker title there. */
const summaryOwnsHeading = computed(() => onOverview.value && panel.value === 'summary');

function panelTo(id) {
  const query = {};
  if (book.value === 'funds') query.book = 'funds';
  if (id !== 'summary') query.panel = id;
  return { name: profile.value.routes.overview, query };
}

function sectionOn(name) {
  return route.name === name || (name === profile.value.routes.holdings && route.name === profile.value.routes.analyst);
}

function notifyKiteOpener() {
  const returned = route.query.connected || route.query.error;
  if (profile.value.id !== 'kite' || !window.opener || window.opener === window || !returned) return false;
  window.opener.postMessage({
    source: 'gyanwire-kite',
    connected: route.query.connected || '',
    error: route.query.error || '',
  }, window.location.origin);
  window.close();
  window.setTimeout(() => {
    if (!window.closed) load();
  }, 400);
  return true;
}

onMounted(() => {
  if (notifyKiteOpener()) return;
  load();
});
watch(() => profile.value.id, () => load());
watch(() => route.query.connected, (value) => {
  if (value && (!window.opener || window.opener === window)) load();
});
watch(() => route.query.book, () => {
  if (book.value !== 'shares' || route.query.book !== 'funds') return;
  const query = { ...route.query };
  delete query.book;
  router.replace({ name: route.name, params: route.params, query });
});
watch(
  () => [route.name, route.query.panel, book.value],
  () => {
    if (route.name !== profile.value.routes.overview) return;
    const requested = route.query.panel;
    if (requested == null || requested === '') return;
    const id = Array.isArray(requested) ? requested[0] : requested;
    if (id !== 'summary' && overviewPanels(book.value).some((item) => item.id === id)) return;
    const query = { ...route.query };
    delete query.panel;
    router.replace({ name: route.name, params: route.params, query });
  },
);
</script>

<template>
  <main class="account-page">
    <RouterLink class="page-back" :to="{ name: 'mcp-servers' }">
      ← MCP servers
    </RouterLink>

    <header class="account-page__hero">
      <p class="account-page__kicker">Share Market</p>
      <p v-if="summaryOwnsHeading" class="account-page__title">{{ profile.title }}</p>
      <h1 v-else>{{ profile.title }}</h1>
      <p v-if="showHeaderStatus && connected && saved && savedAt">Saved {{ savedWhen }}</p>
      <p v-else-if="showHeaderStatus && connected && !saved">{{ profile.title }} is connected. Refresh data to download your holdings.</p>
      <p v-else-if="showHeaderStatus && connected">A summary of what {{ profile.title }} sent.</p>
      <p v-else-if="showHeaderStatus">Connect {{ profile.title }}, then choose shares or mutual funds.</p>
    </header>

    <div v-if="connected" class="mcp-actions mcp-actions--tools">
      <button v-if="!(onOverview && panel === 'summary')" type="button" class="btn btn--primary" :disabled="busy" @click="refresh">
        {{ busy ? 'Refreshing…' : 'Refresh data' }}
      </button>
      <button
        type="button"
        class="icon-btn icon-btn--rupees"
        :class="{ 'is-on': valuesHidden }"
        :aria-pressed="valuesHidden"
        :aria-label="valuesHidden ? 'Show cash values' : 'Hide cash values'"
        :title="valuesHidden ? 'Show cash values' : 'Hide cash values'"
        @click="toggleValues"
      >
        <EyeOff v-if="valuesHidden" class="ui-icon" :size="18" aria-hidden="true" />
        <Eye v-else class="ui-icon" :size="18" aria-hidden="true" />
        <span v-if="valuesHidden" class="icon-btn__mask" aria-hidden="true">{{ RUPEE_MASK }}</span>
      </button>
    </div>

    <nav v-if="connected" class="mcp-nav" :aria-label="profile.title">
      <div class="mcp-nav__books" role="group" aria-label="Category">
        <button
          type="button"
          class="category"
          :class="{ 'is-active': book === 'shares' }"
          :aria-pressed="book === 'shares'"
          @click="select('shares')"
        >
          Shares
        </button>
        <button
          type="button"
          class="category"
          :class="{ 'is-active': book === 'funds' }"
          :aria-pressed="book === 'funds'"
          @click="select('funds')"
        >
          Mutual funds
        </button>
      </div>
      <div class="mcp-nav__pages">
        <RouterLink
          v-for="link in links"
          :key="link.name"
          v-slot="{ href, navigate }"
          custom
          :to="location({ name: link.name })"
        >
          <a
            :href="href"
            class="category"
            :class="{ 'is-active': sectionOn(link.name) }"
            :aria-current="sectionOn(link.name) ? 'page' : undefined"
            @click="navigate"
          >
            {{ link.label }}
          </a>
        </RouterLink>
      </div>
      <div
        v-if="onOverview"
        id="overview-sections"
        class="mcp-subnav"
        role="group"
        aria-label="Overview"
      >
        <RouterLink
          v-for="item in panels"
          :key="item.id"
          v-slot="{ href, navigate }"
          custom
          :to="panelTo(item.id)"
        >
          <a
            :href="href"
            class="mcp-subnav__link"
            :class="{ 'is-active': panel === item.id }"
            :aria-current="panel === item.id ? 'location' : undefined"
            @click="navigate"
          >
            {{ item.label }}
          </a>
        </RouterLink>
      </div>
    </nav>

    <p v-if="error" class="account-notice form-error" role="alert">{{ error }}</p>
    <p v-else-if="notice" class="account-notice" role="status">{{ notice }}</p>
    <PageSkeleton v-if="loading" variant="facts" :label="`Loading ${profile.title}`" />
    <RouterView v-else />

    <p class="disclaimer">Informational only. Not investment advice. {{ profile.title }} is the source of the holdings.</p>

    <AppDialog v-model:open="connectOpen" :title="`Couldn't connect to ${profile.title}`" :description="connectError">
      <div class="mcp-actions">
        <RouterLink class="btn btn--primary" :to="{ name: 'research', query: { industry: 'Share Market' } }">
          Back to Share Market
        </RouterLink>
        <button type="button" class="btn btn--ghost" @click="connectOpen = false">Stay on this page</button>
      </div>
    </AppDialog>
  </main>
</template>
