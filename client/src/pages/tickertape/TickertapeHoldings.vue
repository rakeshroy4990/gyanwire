<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowUpDown, ChevronDown, ChevronUp } from '@lucide/vue';
import HoldingsMap from '../../components/portfolio/HoldingsMap.vue';
import { usePortfolioReference } from '../../composables/usePortfolioReference.js';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { buildBookFacts } from '../../services/portfolio/bookFacts.js';
import { percentText } from '../../services/portfolio/metrics.js';
import { formatAmount, holdingsPage } from '../../utils/mcpView.js';

const SHARE_COLUMNS = [
  { key: 'symbol', label: 'Symbol', numeric: false },
  { key: 'weight', label: 'Share', numeric: true },
  { key: 'pnl', label: 'Versus cost', numeric: true },
  { key: 'dayRupees', label: 'Today', numeric: true },
  { key: 'dividendRupees', label: 'Dividends / year', numeric: true },
];

const FUND_COLUMNS = [
  { key: 'name', label: 'Fund', numeric: false },
  { key: 'weight', label: 'Share', numeric: true },
  { key: 'category', label: 'Category', numeric: false },
  { key: 'xirr', label: 'XIRR', numeric: true },
  { key: 'pnl', label: 'Versus cost', numeric: true },
];

const { profile, connected, model } = useShareMarket();
const { money, hidden } = useRupeePrivacy();
const { book, location } = useTickertapeBook();
const { reference } = usePortfolioReference();
const positions = computed(() => model.value.positions || []);
const books = { day: 'Day', net: 'Net' };
const page = ref(1);
const sortKey = ref('weight');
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
const mapCaption = computed(() => (
  book.value === 'funds'
    ? 'Each block is one fund. Bigger means more of this fund book. Green is ahead of what you invested.'
    : 'Each block is one holding. Bigger means more of the book. Green is up today, red is down.'
));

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
  sortKey.value = 'weight';
  sortDir.value = 'desc';
});

function sortFacts(rows, key, dir) {
  const column = columns.value.some((item) => item.key === key) ? key : 'weight';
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

function signed(value) {
  if (value == null || value === '') return '—';
  const body = money(Math.abs(value));
  if (hidden.value) return body;
  if (value > 0) return `+${body}`;
  if (value < 0) return `−${body}`;
  return body;
}

function dividend(row) {
  if (row.dividendRupees == null) return 'No dividend yet';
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
  const name = row.step === 'news' ? profile.value.routes.news : profile.value.routes.learn;
  const query = book.value === 'funds' ? { fund: row.id } : { symbol: row.symbol };
  return location({ name, query });
}

function rowLabel(row) {
  return book.value === 'funds' ? (row.name || row.id) : row.symbol;
}
</script>

<template>
  <section v-if="!connected" class="account-card">
    <h2>Holdings</h2>
    <p v-if="book === 'funds'">Connect {{ profile.title }} to see the mutual funds on the account.</p>
    <p v-else>Connect {{ profile.title }} to see the shares on the account.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <section v-else-if="book === 'funds' && !facts.rows.length" class="account-card">
    <h2>Holdings</h2>
    <p>{{ profile.title }} did not send a mutual fund.</p>
  </section>

  <section v-else-if="book === 'shares' && !facts.rows.length && !positions.length" class="account-card">
    <h2>Holdings</h2>
    <p>{{ profile.title }} did not send a share.</p>
  </section>

  <div v-else class="mcp-books">
    <section v-if="facts.rows.length" class="mcp-holdings" :aria-label="book === 'funds' ? 'Mutual funds' : 'Shares'">
      <HoldingsMap :rows="facts.rows" :caption="mapCaption" />
      <p v-if="book === 'shares' && facts.dividendSkipped" class="mcp-note">
        We could not find a dividend for {{ facts.dividendSkipped }} {{ facts.dividendSkipped === 1 ? 'holding' : 'holdings' }}.
      </p>
      <div class="mcp-holdings__scroll">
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
              <th v-if="book === 'shares'" scope="col" class="mcp-table__action"><span class="sr-only">Analysts</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in view.rows" :key="row.id">
              <th scope="row">{{ rowLabel(row) }}</th>
              <td class="num">{{ share(row) }}</td>
              <template v-if="book === 'funds'">
                <td class="name">{{ row.category || '—' }}</td>
                <td class="num">{{ xirr(row) }}</td>
                <td class="num">{{ signed(row.pnl) }}</td>
              </template>
              <template v-else>
                <td class="num">{{ signed(row.pnl) }}</td>
                <td class="num">{{ signed(row.dayRupees) }}</td>
                <td class="num">{{ dividend(row) }}</td>
              </template>
              <td>
                <RouterLink :to="stepTo(row)">{{ row.verbLabel }}</RouterLink>
              </td>
              <td v-if="book === 'shares'">
                <RouterLink :to="location({ name: profile.routes.analyst, params: { symbol: row.symbol } })">Analysts</RouterLink>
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
      <div class="mcp-holdings__scroll">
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
