<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useMediaQuery } from '@vueuse/core';
import { ArrowUpDown, ChevronDown, ChevronUp } from '@lucide/vue';
import { usePortfolioReference } from '../../composables/usePortfolioReference.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { buildBookFacts } from '../../services/portfolio/bookFacts.js';
import { percentText } from '../../services/portfolio/metrics.js';
import { holdingStepTo, shareStepLabel } from '../../utils/holdingStep.js';
import { formatAmount, holdingsPage } from '../../utils/mcpView.js';

const SHARE_COLUMNS = [
  { key: 'symbol', label: 'Symbol', numeric: false },
  { key: 'quantity', label: 'Quantity', numeric: true },
  { key: 'averagePrice', label: 'Avg. buy price', numeric: true },
  { key: 'invested', label: 'Total invested', numeric: true },
  { key: 'value', label: 'Current value', numeric: true },
  { key: 'weight', label: 'Weight', numeric: true },
  { key: 'pnl', label: 'Unrealized P&L', numeric: true },
  { key: 'returnPct', label: 'Return', numeric: true },
  { key: 'dividendRupees', label: 'Dividends / year', numeric: true },
];

const FUND_COLUMNS = [
  { key: 'name', label: 'Fund', numeric: false },
  { key: 'weight', label: 'Share', numeric: true },
  { key: 'category', label: 'Category', numeric: false },
  { key: 'xirr', label: 'XIRR', numeric: true },
  { key: 'pnl', label: 'Versus cost', numeric: true },
];

const compact = useMediaQuery('(max-width: 1023px), (max-height: 500px) and (orientation: landscape)');
const { profile, connected, ready, model } = useShareMarket();
const { money, hidden } = useRupeePrivacy();
const { book, location } = useTickertapeBook();
const { reference } = usePortfolioReference();
const positions = computed(() => model.value.positions || []);
const books = { day: 'Day', net: 'Net' };
const page = ref(1);
const defaultSortKey = computed(() => (book.value === 'funds' ? 'weight' : 'invested'));
const sortKey = ref(defaultSortKey.value);
const sortDir = ref('desc');

const facts = computed(() => buildBookFacts({
  book: book.value,
  rows: book.value === 'funds' ? (model.value.funds || []) : (model.value.holdings || []),
  dividendYields: reference.value?.dividendYields || {},
  dividends: reference.value?.dividends || {},
  dividendPerShare: reference.value?.dividendPerShare || {},
}));

const columns = computed(() => (book.value === 'funds' ? FUND_COLUMNS : SHARE_COLUMNS));

const ordered = computed(() => sortFacts(facts.value.rows, sortKey.value, sortDir.value));
const view = computed(() => holdingsPage(ordered.value, page.value));

const compactSortWay = computed(() => {
  const column = columns.value.find((item) => item.key === sortKey.value) || columns.value[1];
  if (!column.numeric) return sortDir.value === 'asc' ? 'A to Z' : 'Z to A';
  return sortDir.value === 'asc' ? 'Smallest first' : 'Largest first';
});

const sortCaption = computed(() => {
  const column = columns.value.find((item) => item.key === sortKey.value) || columns.value[1];
  const way = column.numeric
    ? (sortDir.value === 'asc' ? 'smallest first' : 'largest first')
    : (sortDir.value === 'asc' ? 'A to Z' : 'Z to A');
  const noun = book.value === 'funds' ? 'Mutual funds' : 'Shares';
  return `${noun} sorted by ${column.label}, ${way}, ${view.value.from}–${view.value.to} of ${view.value.total}`;
});

watch(view, (next) => {
  if (page.value !== next.page) page.value = next.page;
});

watch(book, () => {
  page.value = 1;
  sortKey.value = defaultSortKey.value;
  sortDir.value = 'desc';
});

function sortFacts(rows, key, dir) {
  const column = columns.value.some((item) => item.key === key) ? key : defaultSortKey.value;
  const numeric = !['symbol', 'name', 'category'].includes(column);
  const sign = dir === 'asc' ? 1 : -1;
  return [...(rows || [])].sort((a, b) => {
    const left = a[column];
    const right = b[column];
    const leftMissing = left == null || left === '';
    const rightMissing = right == null || right === '';
    if (leftMissing && rightMissing) return String(a.id).localeCompare(String(b.id));
    if (leftMissing) return 1;
    if (rightMissing) return -1;
    const compared = numeric
      ? Number(left) - Number(right)
      : String(left).localeCompare(String(right), 'en', { sensitivity: 'base' });
    if (compared !== 0) return compared * sign;
    return String(a.id).localeCompare(String(b.id));
  });
}

function toggleSort(column) {
  if (sortKey.value === column.key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = column.key;
    sortDir.value = column.numeric ? 'desc' : 'asc';
  }
  page.value = 1;
}

function ariaSort(key) {
  if (sortKey.value !== key) return 'none';
  return sortDir.value === 'asc' ? 'ascending' : 'descending';
}

function share(row) {
  return percentText(row.weight) || '—';
}

function rupee(value) {
  return value == null ? '—' : money(value);
}

function signed(value) {
  if (value == null || value === '') return '—';
  const body = money(Math.abs(value));
  if (hidden.value) return body;
  if (value > 0) return `+${body}`;
  if (value < 0) return `−${body}`;
  return body;
}

function dividend(row) {
  if (row.dividendRupees == null) return 'Unavailable';
  return money(row.dividendRupees);
}

function xirr(row) {
  if (row.xirr == null) return '—';
  const formatted = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(row.xirr);
  return `${formatted}%`;
}

function plain(value) {
  return value == null || value === '' ? '—' : formatAmount(value);
}

function stepTo(row) {
  return location(holdingStepTo(row, { book: book.value, routes: profile.value.routes }));
}

function rowLabel(row) {
  return book.value === 'funds' ? (row.name || row.id) : [row.symbol, row.exchange].filter(Boolean).join(' · ');
}

function onCompactSort(event) {
  const key = event.target.value;
  if (sortKey.value === key) return;
  toggleSort(columns.value.find((column) => column.key === key) || columns.value[0]);
}
</script>

<template>
  <section v-if="ready && !connected" class="account-card">
    <h2>Holdings</h2>
    <p v-if="book === 'funds'">Connect {{ profile.title }} to see the mutual funds on the account.</p>
    <p v-else>Connect {{ profile.title }} to see the shares on the account.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <section v-else-if="ready && book === 'funds' && !facts.rows.length" class="account-card">
    <h2>Holdings</h2>
    <p>{{ profile.title }} did not send a mutual fund.</p>
  </section>

  <section v-else-if="ready && book === 'shares' && !facts.rows.length && !positions.length" class="account-card">
    <h2>Holdings</h2>
    <p>{{ profile.title }} did not send a share.</p>
  </section>

  <div v-else-if="ready" class="mcp-books">
    <section v-if="facts.rows.length" class="mcp-holdings" :aria-label="book === 'funds' ? 'Mutual funds' : 'Shares'">
      <p v-if="book === 'shares' && facts.dividendSkipped" class="mcp-note">
        Dividend data unavailable for {{ facts.dividendSkipped }} {{ facts.dividendSkipped === 1 ? 'holding' : 'holdings' }}.
      </p>
      <p v-if="book === 'shares'" class="mcp-note">Values use the broker snapshot. Annual dividend figures are indicative estimates, not actual receipts or guaranteed payouts.</p>
      <div v-if="compact" class="mcp-holding-sort">
        <label>
          Sort
          <select :value="sortKey" @change="onCompactSort">
            <option v-for="column in columns" :key="column.key" :value="column.key">{{ column.label }}</option>
          </select>
        </label>
        <button
          type="button"
          class="btn btn--ghost"
          :aria-label="`Sort direction: ${compactSortWay}`"
          @click="sortDir = sortDir === 'asc' ? 'desc' : 'asc'"
        >
          {{ compactSortWay }}
        </button>
      </div>
      <ul v-if="compact" class="mcp-holding-cards">
        <li v-for="row in view.rows" :key="row.id" class="mcp-holding-card">
          <div class="mcp-holding-card__top">
            <strong>{{ rowLabel(row) }}</strong>
            <RouterLink :to="stepTo(row)">{{ book === 'funds' ? row.verbLabel : shareStepLabel() }}</RouterLink>
          </div>
          <dl>
            <template v-if="book === 'funds'">
              <div><dt>Share</dt><dd>{{ share(row) }}</dd></div>
              <div><dt>Category</dt><dd>{{ row.category || '—' }}</dd></div>
              <div><dt>XIRR</dt><dd>{{ xirr(row) }}</dd></div>
              <div><dt>Versus cost</dt><dd>{{ signed(row.pnl) }}</dd></div>
            </template>
            <template v-else>
              <div><dt>Quantity</dt><dd>{{ plain(row.quantity) }}</dd></div>
              <div><dt>Avg. buy price</dt><dd>{{ rupee(row.averagePrice) }}</dd></div>
              <div><dt>Total invested</dt><dd>{{ rupee(row.invested) }}</dd></div>
              <div><dt>Current value</dt><dd>{{ rupee(row.value) }}</dd></div>
              <div><dt>Weight</dt><dd>{{ share(row) }}</dd></div>
              <div><dt>Unrealized P&L</dt><dd>{{ signed(row.pnl) }}</dd></div>
              <div><dt>Return</dt><dd>{{ percentText(row.returnPct) || "—" }}</dd></div>
              <div><dt>Dividends / year</dt><dd>{{ dividend(row) }}</dd></div>
            </template>
          </dl>
        </li>
      </ul>
      <div v-else class="mcp-holdings__scroll">
        <table class="mcp-table mcp-table--sortable">
          <caption class="sr-only">{{ sortCaption }}</caption>
          <thead>
            <tr>
              <th
                v-for="column in columns"
                :key="column.key"
                scope="col"
                :class="{ num: column.numeric }"
                :aria-sort="ariaSort(column.key)"
              >
                <button type="button" class="mcp-sort" :class="{ 'is-active': sortKey === column.key }" @click="toggleSort(column)">
                  {{ column.label }}
                  <ChevronDown v-if="sortKey === column.key && sortDir === 'desc'" :size="14" aria-hidden="true" />
                  <ChevronUp v-else-if="sortKey === column.key" :size="14" aria-hidden="true" />
                  <ArrowUpDown v-else class="mcp-sort__hint" :size="14" aria-hidden="true" />
                </button>
              </th>
              <th scope="col">Step</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in view.rows" :key="row.id">
              <th scope="row">{{ rowLabel(row) }}</th>
              <template v-if="book === 'funds'">
                <td class="num">{{ share(row) }}</td>
                <td class="name">{{ row.category || '—' }}</td>
                <td class="num">{{ xirr(row) }}</td>
                <td class="num">{{ signed(row.pnl) }}</td>
              </template>
              <template v-else>
                <td class="num">{{ plain(row.quantity) }}</td>
                <td class="num">{{ rupee(row.averagePrice) }}</td>
                <td class="num">{{ rupee(row.invested) }}</td>
                <td class="num">{{ rupee(row.value) }}</td>
                <td class="num">{{ share(row) }}</td>
                <td class="num">{{ signed(row.pnl) }}</td>
                <td class="num">{{ percentText(row.returnPct) || "—" }}</td>
                <td class="num">{{ dividend(row) }}</td>
              </template>
              <td>
                <RouterLink :to="stepTo(row)">{{ book === 'funds' ? row.verbLabel : shareStepLabel() }}</RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <nav v-if="view.pages > 1" class="results-pager" :aria-label="book === 'funds' ? 'Mutual fund pages' : 'Holdings pages'">
        <button type="button" class="btn btn--ghost" :disabled="view.page <= 1" @click="page = view.page - 1">
          Previous
        </button>
        <p class="results-pager__status">{{ view.from }}–{{ view.to }} of {{ view.total }}</p>
        <button type="button" class="btn btn--ghost" :disabled="view.page >= view.pages" @click="page = view.page + 1">
          Next
        </button>
      </nav>
    </section>

    <section v-if="book === 'shares' && positions.length" class="mcp-holdings" aria-label="Positions">
      <h3>Positions</h3>
      <ul v-if="compact" class="mcp-holding-cards">
        <li v-for="(row, index) in positions" :key="row.book + row.symbol + index" class="mcp-holding-card">
          <div class="mcp-holding-card__top">
            <strong>{{ row.symbol || '—' }}</strong>
            <span>{{ books[row.book] || row.book || '—' }}</span>
          </div>
          <dl>
            <div><dt>Quantity</dt><dd>{{ plain(row.quantity) }}</dd></div>
            <div><dt>Product</dt><dd>{{ row.product || '—' }}</dd></div>
            <div><dt>P&amp;L</dt><dd>{{ money(row.pnl) }}</dd></div>
          </dl>
        </li>
      </ul>
      <div v-else class="mcp-holdings__scroll">
        <table class="mcp-table">
          <caption class="sr-only">Positions saved from {{ profile.title }}</caption>
          <thead>
            <tr>
              <th scope="col">Book</th>
              <th scope="col">Symbol</th>
              <th scope="col" class="num">Quantity</th>
              <th scope="col">Product</th>
              <th scope="col" class="num">P&amp;L</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in positions" :key="row.book + row.symbol + index">
              <th scope="row">{{ books[row.book] || row.book || '—' }}</th>
              <td>{{ row.symbol || '—' }}</td>
              <td class="num">{{ plain(row.quantity) }}</td>
              <td>{{ row.product || '—' }}</td>
              <td class="num">{{ money(row.pnl) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
