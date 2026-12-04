<script setup>
import { computed, onMounted, watch } from 'vue';
import { RouterLink, RouterView, useRoute } from 'vue-router';
import AppDialog from '../../components/ui/AppDialog.vue';
import PageSkeleton from '../../components/ui/PageSkeleton.vue';
import { useTickertapeMcp } from '../../composables/useTickertapeMcp.js';

const route = useRoute();
const { connected, saved, savedAt, error, connectError, dismissConnectError, notice, loading, busy, load, refresh } = useTickertapeMcp();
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

const links = [
  { name: 'tickertape-mcp', label: 'Overview' },
  { name: 'tickertape-holdings', label: 'Holdings' },
  { name: 'tickertape-news', label: 'News' },
  { name: 'tickertape-learn', label: 'Learn' },
];

onMounted(load);
watch(() => route.query.connected, (value) => {
  if (value) load();
});
</script>

<template>
  <main class="account-page">
    <RouterLink class="page-back" :to="{ name: 'research', query: { industry: 'Share Market' } }">
      ← Back to Share Market
    </RouterLink>

    <header class="account-page__hero">
      <p class="account-page__kicker">Share Market</p>
      <h1>Tickertape</h1>
      <p v-if="connected && saved && savedAt">Saved {{ savedWhen }}</p>
      <p v-else-if="connected && !saved">Tickertape is connected. Refresh data to download your holdings.</p>
      <p v-else-if="connected">A summary of what Tickertape sent.</p>
      <p v-else>Connect Tickertape, then open holdings, news, and what to learn next.</p>
    </header>

    <div v-if="connected" class="mcp-actions">
      <button type="button" class="btn btn--primary" :disabled="busy" @click="refresh">
        {{ busy ? 'Refreshing…' : 'Refresh data' }}
      </button>
    </div>

    <nav v-if="connected" class="mcp-nav" aria-label="Tickertape">
      <RouterLink
        v-for="link in links"
        :key="link.name"
        v-slot="{ href, navigate, isExactActive }"
        custom
        :to="{ name: link.name }"
      >
        <a
          :href="href"
          class="category"
          :class="{ 'is-active': isExactActive || (link.name === 'tickertape-holdings' && route.name === 'tickertape-analyst') }"
          :aria-current="isExactActive || (link.name === 'tickertape-holdings' && route.name === 'tickertape-analyst') ? 'page' : undefined"
          @click="navigate"
        >
          {{ link.label }}
        </a>
      </RouterLink>
    </nav>

    <p v-if="error" class="account-notice form-error" role="alert">{{ error }}</p>
    <p v-else-if="notice" class="account-notice" role="status">{{ notice }}</p>
    <PageSkeleton v-if="loading" variant="facts" label="Loading Tickertape" />
    <RouterView v-else />

    <p class="disclaimer">Informational only. Not investment advice. Tickertape is the source of the holdings.</p>

    <AppDialog v-model:open="connectOpen" title="Couldn't connect to Tickertape" :description="connectError">
      <div class="mcp-actions">
        <RouterLink class="btn btn--primary" :to="{ name: 'research', query: { industry: 'Share Market' } }">
          Back to Share Market
        </RouterLink>
        <button type="button" class="btn btn--ghost" @click="connectOpen = false">Stay on this page</button>
      </div>
    </AppDialog>
  </main>
</template>
