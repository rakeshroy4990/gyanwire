<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useTickertapeMcp } from '../../composables/useTickertapeMcp.js';
import { holdingsPage, learnSteps } from '../../utils/mcpView.js';

const { connected, model } = useTickertapeMcp();
const steps = computed(() => learnSteps(model.value.holdings));
const page = ref(1);
const view = computed(() => holdingsPage(steps.value, page.value));
const listed = computed(() => steps.value.some((step) => step.symbol));

watch(view, (next) => {
  if (page.value !== next.page) page.value = next.page;
});
</script>

<template>
  <section v-if="!connected" class="account-card">
    <h2>Learn</h2>
    <p>Connect Tickertape. The next steps are based on the shares that come back.</p>
    <RouterLink class="btn btn--primary" :to="{ name: 'tickertape-mcp' }">Go to connect</RouterLink>
  </section>

  <section v-else-if="!listed" class="account-card">
    <h2>Learn</h2>
    <p>{{ steps[0].detail }}</p>
    <RouterLink class="btn btn--primary" :to="steps[0].to">Open holdings</RouterLink>
  </section>

  <section v-else class="mcp-holdings" aria-label="Learning steps">
    <div class="mcp-holdings__scroll">
      <table class="mcp-table">
        <caption class="sr-only">
          Next step for each symbol, {{ view.from }}–{{ view.to }} of {{ view.total }}
        </caption>
        <thead>
          <tr>
            <th scope="col">Symbol</th>
            <th scope="col">Next step</th>
            <th scope="col"><span class="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="step in view.rows" :key="step.symbol">
            <th scope="row">{{ step.symbol }}</th>
            <td class="name">{{ step.title }}</td>
            <td>
              <RouterLink :to="step.to">News</RouterLink>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <nav v-if="view.pages > 1" class="results-pager" aria-label="Learning pages">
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
