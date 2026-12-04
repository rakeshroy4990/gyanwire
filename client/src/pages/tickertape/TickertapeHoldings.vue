<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useTickertapeMcp } from '../../composables/useTickertapeMcp.js';
import {
  formatAmount,
  formatChange,
  holdingAmount,
  holdingsByAmount,
  holdingsPage,
  holdingsTotal,
} from '../../utils/mcpView.js';

const { connected, model } = useTickertapeMcp();
const page = ref(1);
const ordered = computed(() => holdingsByAmount(model.value.holdings));
const view = computed(() => holdingsPage(ordered.value, page.value));
const total = computed(() => holdingsTotal(ordered.value));

watch(view, (next) => {
  if (page.value !== next.page) page.value = next.page;
});

function amount(holding) {
  const value = holdingAmount(holding);
  return value == null ? '—' : formatAmount(value);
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
    <p>Connect Tickertape to see the shares on the account.</p>
    <RouterLink class="btn btn--primary" :to="{ name: 'tickertape-mcp' }">Go to connect</RouterLink>
  </section>

  <section v-else-if="!model.holdings.length" class="account-card">
    <h2>Holdings</h2>
    <p>Tickertape did not send a share with a symbol and a quantity, price, or value.</p>
  </section>

  <section v-else class="mcp-holdings" aria-label="Holdings">
    <p v-if="total != null" class="mcp-total">Total amount <strong>{{ formatAmount(total) }}</strong></p>
    <div class="mcp-holdings__scroll">
      <table class="mcp-table">
        <caption class="sr-only">
          Holdings by amount, {{ view.from }}–{{ view.to }} of {{ view.total }}
        </caption>
        <thead>
          <tr>
            <th scope="col">Symbol</th>
            <th scope="col">Name</th>
            <th scope="col" class="num">Quantity</th>
            <th scope="col" class="num">Price</th>
            <th scope="col" class="num">Amount</th>
            <th scope="col" class="num">Change</th>
            <th scope="col"><span class="sr-only">Analysts</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="holding in view.rows" :key="holding.symbol">
            <th scope="row">{{ holding.symbol }}</th>
            <td class="name">{{ holding.name || '—' }}</td>
            <td class="num">{{ plain(holding.quantity) }}</td>
            <td class="num">{{ plain(holding.price) }}</td>
            <td class="num">{{ amount(holding) }}</td>
            <td class="num">{{ change(holding.change) }}</td>
            <td>
              <RouterLink :to="{ name: 'tickertape-analyst', params: { symbol: holding.symbol } }">Analysts</RouterLink>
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
</template>
