<script setup>
import { computed } from 'vue';

const props = defineProps({
  view: { type: Object, default: null },
});

const heading = computed(() => {
  const symbol = props.view?.symbol || '';
  return symbol ? `1-year forecast for ${symbol}` : '1-year forecast';
});
</script>

<template>
  <section v-if="view" class="card stock-forecast" :aria-label="heading">
    <div class="stock-forecast__row">
      <h4>{{ heading }}</h4>
      <div v-if="view.status === 'ready'" class="stock-forecast__value">
        <p
          v-if="view.riseLabel"
          class="stock-forecast__rise"
          :class="{ 'stock-forecast__rise--down': Math.round(view.risePct * 10) < 0 }"
        >{{ view.riseLabel }}</p>
        <p v-if="view.fallLabel" class="stock-forecast__fall">
          {{ view.fallLabel.startsWith('If selling continues') ? view.fallLabel : `If selling continues: ${view.fallLabel}` }}
        </p>
      </div>
    </div>

    <p v-if="view.status === 'loading'" class="stock-forecast__note" role="status">
      {{ view.message || `Reading the 1-year forecast for ${view.symbol}…` }}
    </p>
    <p v-else-if="view.status === 'error'" class="account-notice form-error" role="alert">
      {{ view.message }}
    </p>
    <p v-else-if="view.status === 'unavailable'" class="stock-forecast__note" role="status">
      {{ view.message || `A 1-year forecast is unavailable for ${view.symbol} because analyst targets were not published.` }}
    </p>

    <template v-else-if="view.status === 'ready'">
      <p v-if="view.fallNote" class="stock-forecast__note" role="status">{{ view.fallNote }}</p>
      <p v-if="view.asOf" class="stock-forecast__note">Analyst targets dated {{ view.asOf }}.</p>
      <p class="stock-forecast__note">
        {{ view.note || 'Based on analyst 1-year targets. Informational only. Not investment advice.' }}
      </p>
    </template>
  </section>
</template>

<style scoped>
.card {
  padding: 1rem 1.3rem;
  border-radius: var(--radius, 12px);
  border: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.stock-forecast__row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem 1rem;
}

.stock-forecast__row h4 {
  margin: 0;
  font-size: 1.02rem;
  padding-top: 0.25rem;
}

.stock-forecast__value {
  margin-left: auto;
  text-align: right;
}

.stock-forecast__rise,
.stock-forecast__fall {
  margin: 0;
}

.stock-forecast__rise {
  font-size: 1.6rem;
  font-weight: 700;
  line-height: 1.1;
  color: var(--good);
}

.stock-forecast__rise--down {
  color: var(--danger);
}

.stock-forecast__fall {
  margin-top: 0.2rem;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--danger);
}

.stock-forecast__note {
  margin: 0;
  font-size: 0.82rem;
  color: var(--ink-soft);
  line-height: 1.45;
}

@media (max-width: 560px) {
  .stock-forecast__value {
    margin-left: 0;
    text-align: left;
  }
}
</style>
