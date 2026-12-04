<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useTickertapeMcp } from '../../composables/useTickertapeMcp.js';
import { fetchTickertapeData } from '../../services/tickertape.service.js';
import { formatAmount, formatChange, holdingAmount, readAnalyst, tickertapeNotice } from '../../utils/mcpView.js';

const route = useRoute();
const { connected, model } = useTickertapeMcp();
const symbol = computed(() => String(route.params.symbol || '').toUpperCase());
const holding = computed(() => model.value.holdings.find((row) => row.symbol === symbol.value) || null);
const brief = ref(null);
const error = ref('');
const notice = ref('');
const loading = ref(false);

const amount = computed(() => (holding.value ? holdingAmount(holding.value) : null));
const analystRows = computed(() => {
  const source = brief.value;
  if (!source) return [];
  const rows = [];
  if (present(source.target)) rows.push({ label: 'Target', value: shown(source.target) });
  if (present(source.high)) rows.push({ label: 'High target', value: shown(source.high) });
  if (present(source.low)) rows.push({ label: 'Low target', value: shown(source.low) });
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
    if (present(holding.value.price)) rows.push({ label: 'Price', value: formatAmount(holding.value.price) });
    if (amount.value != null) rows.push({ label: 'Amount', value: formatAmount(amount.value) });
    if (present(holding.value.change)) rows.push({ label: 'Change', value: formatChange(holding.value.change) });
  }
  for (const fact of brief.value?.facts || []) {
    rows.push({ label: fact.label, value: shown(fact.value) });
  }
  return rows;
});

function present(value) {
  return value != null && value !== '';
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

async function loadBrief() {
  error.value = '';
  notice.value = '';
  if (!connected.value || !symbol.value) return;
  loading.value = true;
  try {
    const data = await fetchTickertapeData(symbol.value);
    brief.value = readAnalyst(data?.results, symbol.value);
    notice.value = data?.stale ? (data.notice || 'Tickertape blocked this refresh. Showing the last saved copy.') : '';
  } catch (err) {
    error.value = tickertapeNotice(err.message) || 'Could not load the analyst target.';
  } finally {
    loading.value = false;
  }
}

watch([symbol, connected], loadBrief, { immediate: true });
</script>

<template>
  <section v-if="!connected" class="account-card">
    <h2>Analyst target</h2>
    <p>Connect Tickertape to see a target for this share.</p>
    <RouterLink class="btn btn--primary" :to="{ name: 'tickertape-mcp' }">Go to connect</RouterLink>
  </section>

  <section v-else class="mcp-holdings" aria-label="Analyst target">
    <header class="mcp-page-head">
      <p class="account-page__kicker">{{ symbol }}</p>
      <h2>{{ holding?.name || symbol }}</h2>
      <p v-if="amount != null">Amount {{ formatAmount(amount) }}</p>
    </header>

    <section class="account-card" aria-label="Analyst target">
      <h3>Analyst target</h3>
      <p v-if="notice">{{ notice }}</p>
      <p v-if="loading && !brief">Looking up the analyst target…</p>
      <p v-else-if="error" class="account-notice form-error" role="alert">{{ error }}</p>
      <dl v-else-if="analystRows.length" class="mcp-lines">
        <div v-for="row in analystRows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
      </dl>
      <p v-else>Tickertape did not send an analyst target for {{ symbol }}.</p>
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

    <RouterLink class="btn btn--ghost" :to="{ name: 'tickertape-holdings' }">Back to holdings</RouterLink>
  </section>
</template>
