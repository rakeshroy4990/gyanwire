<script setup>
import { computed, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useShareHistory } from '../../composables/useShareHistory.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { historyCoverage } from '../../utils/shareHistory.js';
import { formatAmount } from '../../utils/mcpView.js';

const router = useRouter();
const { profile, connected, ready, savedAt } = useShareMarket();
const { book, location } = useTickertapeBook();
const { money, hidden } = useRupeePrivacy();
const { events, loading, error, load } = useShareHistory();

watch(
  () => [connected.value, profile.value.id, book.value, savedAt.value],
  () => {
    if (!connected.value || book.value !== 'shares') return;
    load(profile.value.id);
  },
  { immediate: true },
);

const rows = computed(() => events.value);

function shareTo(symbol) {
  return location({ name: profile.value.routes.historyShare, params: { symbol } });
}

function openShare(symbol, event) {
  if (event?.target?.closest?.('a')) return;
  router.push(shareTo(symbol));
}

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
    <h2>History</h2>
    <p v-if="book === 'funds'">Connect {{ profile.title }} so this page can check this book.</p>
    <p v-else>Connect {{ profile.title }} so this page can keep a record of shares bought and sold.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <section v-else-if="ready && book === 'funds'" class="account-card">
    <h2>History</h2>
    <p>This book has no share history. Switch to Shares to see buys and sells.</p>
  </section>

  <template v-else-if="ready">
    <header class="mcp-page-head">
      <h2>History</h2>
      <p v-if="profile.id === 'kite'">Buys and sells from Kite. A fill uses the trade price. A buy with no fill is estimated from average cost. A sell with no fill leaves price and profit blank.</p>
      <p v-else>Buys and sells noticed when {{ profile.title }} was refreshed. Date is the refresh time. Price on a buy is estimated from average cost.</p>
    </header>

    <p v-if="error" class="account-notice form-error" role="alert">{{ error }}</p>
    <p v-else-if="loading" class="mcp-note">Loading share history…</p>

    <section v-else-if="!rows.length" class="account-card">
      <h2>No buys or sells yet</h2>
      <p v-if="profile.id === 'kite'">History fills in after a later refresh records a buy or sell.</p>
      <p v-else>History fills in after a later refresh shows that a share quantity changed.</p>
    </section>

    <section v-else class="mcp-holdings" aria-label="Share buys and sells">
      <p class="mcp-note">{{ coverage.buys }} buy records · {{ coverage.sells }} sell records · Recorded realized P&amp;L {{ signed(coverage.realizedPnl) }} ({{ coverage.knownPnl }} of {{ coverage.sells }} sells have P&amp;L). Not a full trade ledger or tax calculation.</p>
      <div class="mcp-holdings__scroll">
        <table class="mcp-table">
          <caption class="sr-only">Share history, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Share</th>
              <th scope="col">Bought/Sold</th>
              <th scope="col" class="num">Quantity</th>
              <th scope="col">Date</th>
              <th scope="col" class="num">Price</th>
              <th scope="col" class="num">Profit/loss</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, index) in rows"
              :key="`${row.symbol}|${row.recordedAt}|${row.side}|${index}`"
              class="is-openable"
              @click="openShare(row.symbol, $event)"
            >
              <th scope="row" data-label="Share">
                <RouterLink :to="shareTo(row.symbol)">{{ row.symbol }}</RouterLink>
              </th>
              <td data-label="Bought/Sold">{{ row.sideLabel }}</td>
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
