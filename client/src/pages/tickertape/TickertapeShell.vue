<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import AppDialog from '../../components/ui/AppDialog.vue';
import PageSkeleton from '../../components/ui/PageSkeleton.vue';
import KiteHeader from '../../components/mcp/KiteHeader.vue';
import KiteStatStrip from '../../components/mcp/KiteStatStrip.vue';
import KiteNav from '../../components/mcp/KiteNav.vue';
import KiteSubNav from '../../components/mcp/KiteSubNav.vue';
import { useAuth } from '../../composables/useAuth.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { usePortfolioReference } from '../../composables/usePortfolioReference.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { accountSummary } from '../../utils/mcpView.js';
import { overviewPanel, overviewPanels } from '../../utils/overviewPanels.js';

const route = useRoute();
const router = useRouter();
const { book, location, select } = useTickertapeBook();
const { hidden: valuesHidden, toggle: toggleValues } = useRupeePrivacy();
const { fillQuotes, load: loadReference } = usePortfolioReference();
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
  ready,
  busy,
  model,
  load,
  refresh,
  disconnect,
} = useShareMarket();
const { isAuthenticated, userId } = useAuth();
const connectOpen = computed({
  get: () => Boolean(connectError.value),
  set: (open) => {
    if (!open) dismissConnectError();
  },
});

const links = computed(() => [
  { name: profile.value.routes.overview, label: 'Overview' },
  { name: profile.value.routes.holdings, label: 'Holdings' },
  { name: profile.value.routes.deepAnalysis, label: 'Deep Analysis' },
  { name: profile.value.routes.learn, label: 'Learn' },
  { name: profile.value.routes.news, label: 'News' },
  { name: profile.value.routes.history, label: 'History' },
]);
const assets = [
  { key: 'shares', label: 'Shares' },
  { key: 'funds', label: 'Mutual funds' },
];
const sections = computed(() => links.value.map((link) => ({ key: link.name, label: link.label })));
const navigationOpen = ref(false);
const compactRoute = computed(() => route.name === profile.value.routes.deepAnalysis && route.query.layout !== 'classic' && import.meta.env.VITE_COMPACT_ANALYSIS !== 'false');
watch(compactRoute, () => { navigationOpen.value = false; });
const activeSection = computed(() => {
  if (route.name === profile.value.routes.analyst) return profile.value.routes.holdings;
  if (route.name === profile.value.routes.historyShare) return profile.value.routes.history;
  return route.name;
});
const onOverview = computed(() => route.name === profile.value.routes.overview);
const panels = computed(() => overviewPanels(book.value).map((item) => ({ key: item.id, label: item.label })));
const panel = computed(() => overviewPanel(route.query, book.value));

const syncedLabel = computed(() => {
  if (!connected.value || !savedAt.value) return '';
  const date = new Date(savedAt.value);
  if (Number.isNaN(date.getTime())) return '';
  const mins = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000));
  if (mins < 1) return 'Synced just now';
  if (mins === 1) return 'Synced 1 min ago';
  if (mins < 60) return `Synced ${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours === 1) return 'Synced 1 hour ago';
  if (hours < 48) return `Synced ${hours} hours ago`;
  return `Synced ${date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`;
});

const summary = computed(() => {
  const holdings = book.value === 'funds' ? (model.value.funds || []) : (model.value.holdings || []);
  return accountSummary(holdings, model.value.news || [], profile.value.title);
});

const stats = computed(() => {
  if (!connected.value || !saved.value) return [];
  const rows = [];
  const { symbols, priced, stories } = summary.value;
  if (symbols) rows.push({ key: 'symbols', label: symbols === 1 ? 'symbol' : 'symbols', value: symbols });
  if (priced) rows.push({ key: 'priced', label: priced === 1 ? 'with price' : 'with price', value: priced });
  if (stories) rows.push({ key: 'stories', label: stories === 1 ? 'story' : 'stories', value: stories });
  return rows;
});

function panelTo(id) {
  const query = {};
  if (book.value === 'funds') query.book = 'funds';
  if (id !== 'summary') query.panel = id;
  return { name: profile.value.routes.overview, query };
}

function onSection(name) {
  router.push(location({ name }));
}

function onPanel(id) {
  router.push(panelTo(id));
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
watch(userId, () => load());
watch(
  () => [
    connected.value,
    book.value,
    route.name,
    (model.value.holdings || []).map((row) => `${row.symbol}:${row.quantity}`).join(','),
  ],
  () => {
    if (!connected.value || book.value !== 'shares') return;
    if (route.name === profile.value.routes.deepAnalysis) return;
    const holdings = (model.value.holdings || []).flatMap((row) => {
      const symbol = String(row?.symbol || '').trim();
      const quantity = Number(row?.quantity);
      if (!symbol || !Number.isFinite(quantity) || quantity <= 0) return [];
      return [{ symbol, quantity }];
    });
    if (!holdings.length) return;
    loadReference(profile.value.id);
    fillQuotes(holdings, profile.value.id);
  },
  { immediate: true },
);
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
  <main class="account-page kite-shell" :class="{ 'analysis-route': compactRoute, 'analysis-workspace': route.name === profile.routes.deepAnalysis, 'nav-closed': !navigationOpen }">
    <div v-if="compactRoute" class="compact-nav">
      <button type="button" class="btn btn--ghost" :aria-expanded="navigationOpen" @click="navigationOpen=!navigationOpen">{{ profile.title }} menu {{ navigationOpen ? '−' : '+' }}</button>
      <button v-if="!navigationOpen" class="btn btn--ghost" type="button" @click="toggleValues">{{ valuesHidden ? 'Show values' : 'Hide values' }}</button>
    </div>
    <KiteHeader
      :title="profile.title"
      eyebrow="Share market"
      back-label="MCP servers"
      :back-to="{ name: 'mcp-servers' }"
      :connected="connected"
      :synced-label="syncedLabel"
      :values-hidden="valuesHidden"
      :loading="loading"
      :busy="busy"
      @toggle-values="toggleValues"
      @refresh="refresh"
      @disconnect="disconnect"
    >
      <template #stats>
        <KiteStatStrip :stats="stats" :loading="loading && connected" />
      </template>
    </KiteHeader>

    <div class="kite-sticky">
      <KiteNav
        :asset="book"
        :section="activeSection"
        :assets="assets"
        :sections="sections"
        @update:asset="select"
        @update:section="onSection"
      />
      <KiteSubNav
        v-if="onOverview"
        :model-value="panel"
        :items="panels"
        @update:model-value="onPanel"
      />
    </div>

    <p v-if="error" class="account-notice form-error" role="alert">{{ error }}</p>
    <p v-else-if="notice" class="account-notice" role="status">{{ notice }}</p>
    <PageSkeleton v-if="loading || !ready" variant="facts" :label="`Loading ${profile.title}`" />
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

<style scoped>
.kite-shell {
  --kite-sticky-offset: var(--header-block);
  padding-top: 0;
  gap: var(--kite-header-gap);
}
.kite-sticky {
  position: sticky;
  top: var(--kite-sticky-offset);
  z-index: 5;
  background: var(--canvas, inherit);
  backdrop-filter: blur(8px);
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* Keep chrome height stable when Shares/Mutual funds swap sub-nav items. */
  min-height: 5.5rem;
}
@media (max-width: 1023px), (max-height: 500px) and (orientation: landscape) {
  .kite-sticky {
    min-height: 0;
    /* A tall wrapping menu would cover the facts underneath while the page scrolls. */
    position: static;
  }
}

.compact-nav{display:none}
@media(max-width:900px){
  .analysis-route .compact-nav{display:flex;align-items:center;justify-content:space-between}
  .analysis-route.nav-closed :deep(.kh),.analysis-route.nav-closed .kite-sticky{display:none}
  .analysis-route{gap:4px}
}
.analysis-workspace .kite-sticky{position:static;min-height:0}
.analysis-route :deep(.kh){gap:4px;padding-top:4px}
.analysis-route :deep(.kh__logo),.analysis-route :deep(.kh__eyebrow){display:none}
.analysis-route :deep(.kh__title){font-size:18px}
.analysis-route :deep(.kh__row){gap:5px}
.analysis-route :deep(.kn){gap:6px}
@media(max-width:720px){
  .analysis-route :deep(.kh__chip){font-size:11px;padding:0 6px}
  .analysis-route :deep(.kh__identity){gap:4px}
  .analysis-route :deep(.kh__actions){gap:5px;flex-wrap:wrap}
}
</style>
