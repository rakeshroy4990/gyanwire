<script setup>
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useRupeePrivacy } from '../../composables/useRupeePrivacy.js';
import { useShareMarket } from '../../composables/useShareMarket.js';
import { useTickertapeBook } from '../../composables/useTickertapeBook.js';
import { formatAmount, formatChange, holdingAmount, readAnalyst } from '../../utils/mcpView.js';

const route = useRoute();
const { profile, connected, model, results } = useShareMarket();
const { money } = useRupeePrivacy();
const MONEY = new Set(['Price', 'Amount']);
const { location } = useTickertapeBook();
const symbol = computed(() => String(route.params.symbol || '').toUpperCase());
const holding = computed(() => model.value.holdings.find((row) => row.symbol === symbol.value) || null);
const brief = computed(() => readAnalyst(results.value, symbol.value));

const amount = computed(() => (holding.value ? holdingAmount(holding.value) : null));
const analystRows = computed(() => {
  const source = brief.value;
  if (!source) return [];
  const rows = [];
  if (present(source.target)) rows.push({ label: 'Target', value: figure('Target', source.target) });
  if (present(source.high)) rows.push({ label: 'High target', value: figure('High target', source.high) });
  if (present(source.low)) rows.push({ label: 'Low target', value: figure('Low target', source.low) });
  if (present(source.recommendation)) rows.push({ label: 'Recommendation', value: String(source.recommendation) });
  if (present(source.analysts)) rows.push({ label: 'Analysts', value: shown(source.analysts) });
  if (present(source.upside)) rows.push({ label: 'Upside', value: upside(source.upside) });
  if (present(source.buy)) rows.push({ label: 'Buy', value: shown(source.buy) });
  if (present(source.hold)) rows.push({ label: 'Hold', value: shown(source.hold) });
  if (present(source.sell)) rows.push({ label: 'Sell', value: shown(source.sell) });
  return rows;
});
const infoRows = computed(() => {
  const rows = [];
  if (holding.value) {
    if (present(holding.value.quantity)) rows.push({ label: 'Quantity', value: formatAmount(holding.value.quantity) });
    if (present(holding.value.price)) rows.push({ label: 'Price', value: money(holding.value.price) });
    if (amount.value != null) rows.push({ label: 'Amount', value: money(amount.value) });
    if (present(holding.value.change)) rows.push({ label: 'Change', value: formatChange(holding.value.change) });
  }
  for (const fact of brief.value?.facts || []) {
    rows.push({ label: fact.label, value: figure(fact.label, fact.value) });
  }
  return rows;
});

function present(value) {
  return value != null && value !== '';
}

function figure(label, value) {
  if (MONEY.has(label)) return money(value);
  return shown(value);
}

function shown(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return formatAmount(value);
  const text = String(value ?? '').trim();
  if (/^-?\d[\d,]*(\.\d+)?$/.test(text)) return formatAmount(text);
  return text;
}

function upside(value) {
  const text = String(value);
  if (text.includes('%')) return text;
  return formatChange(value);
}
</script>

<template>
  <section v-if="!connected" class="account-card">
    <h2>Analyst target</h2>
    <p>Connect {{ profile.title }} to see a target for this share.</p>
    <RouterLink class="btn btn--primary" :to="location({ name: profile.routes.overview })">Go to connect</RouterLink>
  </section>

  <section v-else class="mcp-holdings" aria-label="Analyst target">
    <header class="mcp-page-head">
      <p class="account-page__kicker">{{ symbol }}</p>
      <h2>{{ holding?.name || symbol }}</h2>
      <p v-if="amount != null">Amount {{ money(amount) }}</p>
    </header>

    <section class="account-card" aria-label="Analyst target">
      <h3>Analyst target</h3>
      <dl v-if="analystRows.length" class="mcp-lines">
        <div v-for="row in analystRows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
      </dl>
      <p v-else>{{ profile.title }} did not send an analyst target for {{ symbol }}.</p>
    </section>

    <section v-if="infoRows.length" class="account-card" aria-label="Information">
      <h3>Information</h3>
      <dl class="mcp-lines">
        <div v-for="row in infoRows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
      </dl>
    </section>

    <RouterLink class="btn btn--ghost" :to="location({ name: profile.routes.holdings })">Back to holdings</RouterLink>
  </section>
</template>
