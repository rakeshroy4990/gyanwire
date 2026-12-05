<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowUpDown, ChevronDown, ChevronUp } from '@lucide/vue';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import {
  formatAmount,
  formatChange,
  fundCategory,
  fundsTotal,
  holdingAmount,
  holdingsPage,
  holdingsTotal,
  sortFunds,
  sortHoldings,
} from '../../utils/mcpView.js';

const COLUMNS = [
  { key: 'symbol', label: 'Symbol', numeric: false },
  { key: 'name', label: 'Name', numeric: false },
  { key: 'quantity', label: 'Quantity', numeric: true },
  { key: 'price', label: 'Price', numeric: true },
  { key: 'amount', label: 'Amount', numeric: true },
  { key: 'change', label: 'Change', numeric: true },
];

const FUND_COLUMNS = [
  { key: 'name', label: 'Fund', numeric: false },
  { key: 'category', label: 'Category', numeric: false },
  { key: 'invested', label: 'Invested', numeric: true },
  { key: 'current', label: 'Current', numeric: true },
  { key: 'return', label: 'Return', numeric: true },
  { key: 'xirr', label: 'XIRR', numeric: true },
];

const { profile, connected, model } = useShareMarket();
const { money } = useRupeePrivacy();
const { book, location } = useTickertapeBook();
const positions = computed(() => model.value.positions || []);
const books = { day: 'Day', net: 'Net' };
const page = ref(1);
const sortKey = ref('amount');
const sortDir = ref('desc');
const fundPage = ref(1);
const fundSortKey = ref('current');
const fundSortDir = ref('desc');
const ordered = computed(() => sortHoldings(model.value.holdings, sortKey.value, sortDir.value));
const view = computed(() => holdingsPage(ordered.value, page.value));
const total = computed(() => holdingsTotal(ordered.value));
const funds = computed(() => model.value.funds || []);
const orderedFunds = computed(() => sortFunds(funds.value, fundSortKey.value, fundSortDir.value));
const fundView = computed(() => holdingsPage(orderedFunds.value, fundPage.value));
const fundCurrent = computed(() => fundsTotal(orderedFunds.value, 'current'));
const fundInvested = computed(() => fundsTotal(orderedFunds.value, 'invested'));
const sortCaption = computed(() => {
  const column = COLUMNS.find((item) => item.key === sortKey.value) || COLUMNS[4];
  const way = column.numeric
    ? (sortDir.value === 'asc' ? 'smallest first' : 'largest first')
    : (sortDir.value === 'asc' ? 'A to Z' : 'Z to A');
  return `Shares sorted by ${column.label}, ${way}, ${view.value.from}–${view.value.to} of ${view.value.total}`;
});
const fundCaption = computed(() => {
  const column = FUND_COLUMNS.find((item) => item.key === fundSortKey.value) || FUND_COLUMNS[3];
  const way = column.numeric
    ? (fundSortDir.value === 'asc' ? 'smallest first' : 'largest first')
    : (fundSortDir.value === 'asc' ? 'A to Z' : 'Z to A');
  return `Mutual funds sorted by ${column.label}, ${way}, ${fundView.value.from}–${fundView.value.to} of ${fundView.value.total}`;
});

watch(view, (next) => {
  if (page.value !== next.page) page.value = next.page;
});

watch(fundView, (next) => {
  if (fundPage.value !== next.page) fundPage.value = next.page;
});

watch(book, () => {
  page.value = 1;
  fundPage.value = 1;
});

function toggleSort(column) {
  if (sortKey.value === column.key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = column.key;
    sortDir.value = column.numeric ? 'desc' : 'asc';
  }
  page.value = 1;
}

function toggleFundSort(column) {
  if (fundSortKey.value === column.key) {
    fundSortDir.value = fundSortDir.value === 'asc' ? 'desc' : 'asc';
  } else {
    fundSortKey.value = column.key;
    fundSortDir.value = column.numeric ? 'desc' : 'asc';
  }
  fundPage.value = 1;
}

function fundAriaSort(key) {
  if (fundSortKey.value !== key) return 'none';
  return fundSortDir.value === 'asc' ? 'ascending' : 'descending';
}

function ariaSort(key) {
  if (sortKey.value !== key) return 'none';
  return sortDir.value === 'asc' ? 'ascending' : 'descending';
}

function amount(holding) {
  return money(holdingAmount(holding));
}

function plain(value) {
  return value == null || value === '' ? '—' : formatAmount(value);
}

function change(value) {
  return value == null || value === '' ? '—' : formatChange(value);
}
</script>

<template>
  <section v-if="!connected" class="account-card">
    <h2>Holdings</h2>
    <p v-if="book === 'funds'">Connect {{ profile.title }} to see the mutual funds on the account.</p>
    <p v-else>Connect {{ profile.title }} to see the shares on the account.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <section v-else-if="book === 'funds' && !funds.length" class="account-card">
    <h2>Holdings</h2>
    <p>{{ profile.title }} did not send a mutual fund.</p>
  </section>

  <section v-else-if="book === 'shares' && !model.holdings.length && !positions.length" class="account-card">
    <h2>Holdings</h2>
    <p>{{ profile.title }} did not send a share.</p>
  </section>

  <div v-else class="mcp-books">
  <section v-if="book === 'shares' && model.holdings.length" class="mcp-holdings" aria-label="Shares">
    <h3 v-if="positions.length">Shares</h3>
    <p v-if="total != null" class="mcp-total">Total amount <strong>{{ money(total) }}</strong></p>
    <div class="mcp-holdings__scroll">
      <table class="mcp-table mcp-table--sortable">
        <caption class="sr-only">{{ sortCaption }}</caption>
        <thead>
          <tr>
            <th
              v-for="column in COLUMNS"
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
            <th scope="col" class="mcp-table__action"><span class="sr-only">Analysts</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="holding in view.rows" :key="holding.symbol">
            <th scope="row">{{ holding.symbol }}</th>
            <td class="name">{{ holding.name || '—' }}</td>
            <td class="num">{{ plain(holding.quantity) }}</td>
            <td class="num">{{ money(holding.price) }}</td>
            <td class="num">{{ amount(holding) }}</td>
            <td class="num">{{ change(holding.change) }}</td>
            <td>
              <RouterLink :to="location({ name: profile.routes.analyst, params: { symbol: holding.symbol } })">Analysts</RouterLink>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <nav v-if="view.pages > 1" class="results-pager" aria-label="Holdings pages">
      <button type="button" class="btn btn--ghost" :disabled="view.page <= 1" @click="page = view.page - 1">
        Previous
      </button>
      <p class="results-pager__status">{{ view.from }}–{{ view.to }} of {{ view.total }}</p>
      <button type="button" class="btn btn--ghost" :disabled="view.page >= view.pages" @click="page = view.page + 1">
        Next
      </button>
    </nav>
  </section>

  <section v-if="book === 'funds' && funds.length" class="mcp-holdings" aria-label="Mutual funds">
    <p v-if="fundCurrent != null" class="mcp-total">
      Current value <strong>{{ money(fundCurrent) }}</strong>
      <template v-if="fundInvested != null"> · Invested <strong>{{ money(fundInvested) }}</strong></template>
    </p>
    <div class="mcp-holdings__scroll">
      <table class="mcp-table mcp-table--sortable">
        <caption class="sr-only">{{ fundCaption }}</caption>
        <thead>
          <tr>
            <th
              v-for="column in FUND_COLUMNS"
              :key="column.key"
              scope="col"
              :class="{ num: column.numeric }"
              :aria-sort="fundAriaSort(column.key)"
            >
              <button type="button" class="mcp-sort" :class="{ 'is-active': fundSortKey === column.key }" @click="toggleFundSort(column)">
                {{ column.label }}
                <ChevronDown v-if="fundSortKey === column.key && fundSortDir === 'desc'" :size="14" aria-hidden="true" />
                <ChevronUp v-else-if="fundSortKey === column.key" :size="14" aria-hidden="true" />
                <ArrowUpDown v-else class="mcp-sort__hint" :size="14" aria-hidden="true" />
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="fund in fundView.rows" :key="fund.id">
            <th scope="row" class="name">
              <a v-if="fund.url" :href="fund.url" target="_blank" rel="noopener noreferrer">{{ fund.name }}</a>
              <template v-else>{{ fund.name }}</template>
            </th>
            <td class="name">{{ fundCategory(fund) || '—' }}</td>
            <td class="num">{{ money(fund.invested) }}</td>
            <td class="num">{{ money(fund.current) }}</td>
            <td class="num">{{ change(fund.returnPct) }}</td>
            <td class="num">{{ change(fund.xirr) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <nav v-if="fundView.pages > 1" class="results-pager" aria-label="Mutual fund pages">
      <button type="button" class="btn btn--ghost" :disabled="fundView.page <= 1" @click="fundPage = fundView.page - 1">
        Previous
      </button>
      <p class="results-pager__status">{{ fundView.from }}–{{ fundView.to }} of {{ fundView.total }}</p>
      <button type="button" class="btn btn--ghost" :disabled="fundView.page >= fundView.pages" @click="fundPage = fundView.page + 1">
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
