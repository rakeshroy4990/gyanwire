<script setup>
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useTickertapeMcp } from '../../composables/useTickertapeMcp.js';
import { accountSummary } from '../../utils/mcpView.js';

const { connected, busy, model, connect, disconnect } = useTickertapeMcp();
const summary = computed(() => accountSummary(model.value.holdings, model.value.news));
</script>

<template>
  <section v-if="!connected" class="account-card">
    <h2>Connect</h2>
    <p class="mcp-url">https://mcp.tickertape.in/mcp</p>
    <ol class="mcp-steps">
      <li>Sign in to Gyanwire, then choose Connect.</li>
      <li>Approve market data and portfolio on Tickertape.</li>
      <li>Come back here. Holdings, news, and learning steps each have their own page.</li>
    </ol>
    <div class="mcp-actions">
      <button type="button" class="btn btn--primary" :disabled="busy" @click="connect">
        {{ busy ? 'Opening Tickertape…' : 'Connect' }}
      </button>
    </div>
  </section>

  <section v-else class="account-card">
    <h2>Summary</h2>
    <p>{{ summary.sentence }}</p>
    <dl class="mcp-summary">
      <div>
        <dt>Symbols</dt>
        <dd>{{ summary.symbols }}</dd>
      </div>
      <div>
        <dt>With a quantity</dt>
        <dd>{{ summary.held }}</dd>
      </div>
      <div>
        <dt>With a price</dt>
        <dd>{{ summary.priced }}</dd>
      </div>
      <div>
        <dt>Stories</dt>
        <dd>{{ summary.stories }}</dd>
      </div>
    </dl>
    <div class="mcp-actions">
      <button type="button" class="btn btn--ghost" :disabled="busy" @click="disconnect">Disconnect</button>
    </div>
  </section>
</template>
