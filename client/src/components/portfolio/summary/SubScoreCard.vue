<script setup>
import { computed, onMounted, ref } from 'vue';

const props = defineProps({
  sub: { type: Object, required: true },
  overCapHoldings: { type: Array, default: () => [] },
  capPct: { type: Number, default: 7 },
});

const mounted = ref(false);
onMounted(() => {
  mounted.value = true;
});

const value = computed(() => Math.max(0, Math.min(100, Number(props.sub.value) || 0)));
const tone = computed(() => {
  if (value.value >= 70) return 'good';
  if (value.value >= 50) return 'amber';
  return 'red';
});
const fillWidth = computed(() => (mounted.value ? `${value.value}%` : '0%'));

const caption = computed(() => {
  if (props.sub.key === 'diversification') {
    return value.value >= 70
      ? 'Healthy spread. Keep it up.'
      : 'Concentration is high. Review exposure and investment quality.';
  }
  const n = (props.overCapHoldings || []).length;
  if (n > 0) {
    const s = n === 1 ? '' : 's';
    return `${n} holding${s} above your ${props.capPct}% cap. Needs attention.`;
  }
  return 'No holding above your cap.';
});
</script>

<template>
  <section class="hs-sub" :aria-label="sub.label">
    <div class="hs-sub__row">
      <span class="hs-sub__label">{{ sub.label }}</span>
      <strong class="hs-sub__value" :class="`is-${tone}`">{{ value }}</strong>
    </div>
    <div class="hs-sub__track" aria-hidden="true">
      <div class="hs-sub__fill" :class="`is-${tone}`" :style="{ width: fillWidth }" />
    </div>
    <p class="hs-sub__caption">{{ caption }}</p>
  </section>
</template>

<style scoped>
.hs-sub {
  flex: 1;
  min-width: min(300px, 100%);
  background: var(--hs-card);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-card);
  padding: 24px 28px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-family: 'DM Sans', sans-serif;
  color: var(--hs-ink);
}

.hs-sub__row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
}

.hs-sub__label {
  font-size: 16px;
  font-weight: 700;
}

.hs-sub__value {
  font-family: 'Fraunces', serif;
  font-size: 28px;
  font-weight: 600;
}

.hs-sub__value.is-good,
.hs-sub__fill.is-good {
  color: var(--hs-green);
}

.hs-sub__fill.is-good {
  background: var(--hs-green);
}

.hs-sub__value.is-amber {
  color: var(--hs-amber-text);
}

.hs-sub__fill.is-amber {
  background: var(--hs-amber);
}

.hs-sub__value.is-red {
  color: var(--hs-red-chip-tx);
}

.hs-sub__fill.is-red {
  background: var(--hs-red-chip-tx);
}

.hs-sub__track {
  height: 10px;
  background: var(--hs-track);
  border-radius: 999px;
  overflow: hidden;
}

.hs-sub__fill {
  height: 10px;
  border-radius: 999px;
}

.hs-sub__caption {
  margin: 0;
  font-size: 14px;
  color: var(--hs-ink-2);
}

@media (prefers-reduced-motion: no-preference) {
  .hs-sub__fill {
    transition: width 600ms ease;
  }
}

@media (max-width: 640px) {
  .hs-sub {
    min-width: 0;
    width: 100%;
    padding: 20px 16px;
  }
}
</style>
