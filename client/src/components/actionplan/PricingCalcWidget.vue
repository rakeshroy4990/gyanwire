<script setup>
import { computed, ref, watch } from 'vue';
import { Calculator } from '@lucide/vue';

const props = defineProps({
  pricingSpec: { type: Object, required: true },
});

const unitPrice = ref(Number(props.pricingSpec?.unitPrice) || 1999);
const customers = ref(Number(props.pricingSpec?.week1TargetCustomers) || 3);
const cost = ref(Number(props.pricingSpec?.estimatedWeek1Cost) || 0);

watch(() => props.pricingSpec, (val) => {
  if (!val) return;
  if (Number(val.unitPrice) > 0) unitPrice.value = Number(val.unitPrice);
  if (Number(val.week1TargetCustomers) > 0) customers.value = Number(val.week1TargetCustomers);
  cost.value = Number(val.estimatedWeek1Cost) || 0;
});

const symbol = computed(() => (props.pricingSpec?.currency === 'USD' ? '$' : '₹'));
const locale = computed(() => (props.pricingSpec?.currency === 'USD' ? 'en-US' : 'en-IN'));
const week1Revenue = computed(() => unitPrice.value * customers.value);
const week1Net = computed(() => week1Revenue.value - cost.value);
const monthlyProjection = computed(() => (props.pricingSpec?.monthlyRecurring ? week1Revenue.value * 4 : week1Revenue.value * 3));

function fmt(n) {
  return `${symbol.value}${Number(n || 0).toLocaleString(locale.value)}`;
}
</script>

<template>
  <section class="artifact-card artifact-card--pricing" aria-label="Unit economics calculator">
    <header class="artifact-card__head">
      <span class="artifact-card__kicker"><Calculator class="ui-icon" aria-hidden="true" /> Unit Economics Simulator</span>
    </header>
    <div class="pricing-calc__controls">
      <label class="pricing-calc__slider">
        <span>Pilot price: <strong>{{ fmt(unitPrice) }}</strong></span>
        <input v-model.number="unitPrice" type="range" :min="symbol === '$' ? 19 : 499" :max="symbol === '$' ? 499 : 25000" :step="symbol === '$' ? 10 : 250" />
      </label>
      <label class="pricing-calc__slider">
        <span>Week-1 pilots: <strong>{{ customers }}</strong></span>
        <input v-model.number="customers" type="range" min="1" max="20" step="1" />
      </label>
    </div>
    <dl class="pricing-calc__metrics">
      <div><dt>Week-1 Gross</dt><dd>{{ fmt(week1Revenue) }}</dd></div>
      <div><dt>Week-1 Net</dt><dd>{{ fmt(week1Net) }}</dd></div>
      <div><dt>30-Day Pace</dt><dd>{{ fmt(monthlyProjection) }}</dd></div>
    </dl>
  </section>
</template>
