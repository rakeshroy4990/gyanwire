<script setup>
import { computed, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useShareHistory } from '../../composables/useShareHistory.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { historyCoverage } from '../../utils/shareHistory.js';
import { formatAmount } from '../../utils/mcpView.js';

const route = useRoute();
const { profile, connected, ready, savedAt, model } = useShareMarket();
const { location } = useTickertapeBook();
const { money, hidden } = useRupeePrivacy();
const { events, loading, error, load } = useShareHistory();
const symbol = computed(() => String(route.params.symbol || '').toUpperCase());
const holding = computed(() => (model.value.holdings || []).find((row) => row.symbol === symbol.value) || null);
const historyTo = computed(() => location({ name: profile.value.routes.history }));

watch(
  () => [connected.value, profile.value.id, symbol.value, savedAt.value],
  () => {
    if (!connected.value || !symbol.value) return;
    load(profile.value.id, symbol.value);
  },
  { immediate: true },
);

const coverage = computed(() => historyCoverage(events.value));

function when(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
}

function rupee(value) {
  return value == null ? '—' : money(value);
}

function signed(value) {
  if (value == null) return '—';
  const body = money(Math.abs(value));
  if (hidden.value) return body;
  if (value > 0) return `+${body}`;
  if (value < 0) return `−${body}`;
  return body;
}
</script>

<template>
  <section v-if="ready && !connected" class="account-card">
    <RouterLink class="page-back" :to="historyTo">← Back to History</RouterLink>
    <h2>History</h2>
    <p>Connect {{ profile.title }} so this page can show what was bought and sold in {{ symbol }}.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <template v-else-if="ready">
    <RouterLink class="page-back" :to="historyTo">← Back to History</RouterLink>

    <header class="mcp-page-head">
      <p class="account-page__kicker">{{ symbol }}</p>
      <h2>{{ holding?.name || symbol }} history</h2>
      <p v-if="profile.id === 'kite'">Buys and sells for this share. A fill uses the trade price. A buy with no fill is estimated from average cost. A sell with no fill leaves price and profit blank.</p>
      <p v-else>Buys and sells noticed on refresh for this share.</p>
    </header>

    <p class="mcp-note"><RouterLink :to="location({name: profile.routes.deepAnalysis, query: {symbol}})">Review current company data in Deep Analysis</RouterLink></p>
    <p v-if="holding" class="mcp-note">
      <RouterLink :to="location({ name: profile.routes.analyst, params: { symbol } })">Open holding</RouterLink>
    </p>

    <p v-if="error" class="account-notice form-error" role="alert">{{ error }}</p>
    <p v-else-if="loading" class="mcp-note">Loading {{ symbol }} history…</p>

    <section v-else-if="!events.length" class="account-card">
      <h2>No buys or sells yet</h2>
      <p v-if="profile.id === 'kite'">This share has no recorded buy or sell after a refresh.</p>
      <p v-else>This share has no recorded quantity change after a refresh.</p>
    </section>

    <section v-else class="mcp-holdings" :aria-label="`${symbol} buys and sells`">
      <p class="mcp-note">{{ coverage.buys }} buy records · {{ coverage.sells }} sell records · Recorded realized P&amp;L {{ signed(coverage.realizedPnl) }} ({{ coverage.knownPnl }} of {{ coverage.sells }} sells have P&amp;L). Not a full trade ledger or tax calculation.</p>
      <div class="mcp-holdings__scroll">
        <table class="mcp-table">
          <caption class="sr-only">{{ symbol }} history, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Bought/Sold</th>
              <th scope="col" class="num">Quantity</th>
              <th scope="col">Date</th>
              <th scope="col" class="num">Price</th>
              <th scope="col" class="num">Profit/loss</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in events" :key="`${row.recordedAt}|${row.side}|${index}`">
              <th scope="row" data-label="Bought/Sold">{{ row.sideLabel }}</th>
              <td class="num" data-label="Quantity">{{ formatAmount(row.quantity) }}</td>
              <td data-label="Date">{{ when(row.recordedAt) }}</td>
              <td class="num" data-label="Price">{{ rupee(row.price) }}<small v-if="row.price != null && row.priceBasis !== 'fill'"> · {{ row.priceBasis === 'estimated' ? 'Estimated' : 'Basis unknown' }}</small></td>
              <td class="num" data-label="Profit/loss">{{ signed(row.pnl) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </template>
</template>
