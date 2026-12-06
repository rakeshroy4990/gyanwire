<script setup>
import { computed, onMounted, ref } from 'vue';

const props = defineProps({
  score: { type: Number, default: 0 },
  goodThreshold: { type: Number, default: 75 },
});

const C = 2 * Math.PI * 76;
const mounted = ref(false);

onMounted(() => {
  mounted.value = true;
});

const clamped = computed(() => Math.max(0, Math.min(100, Number(props.score) || 0)));
const progress = computed(() => (mounted.value ? clamped.value : 0));
const dash = computed(() => `${(C * progress.value) / 100} ${C}`);
const stroke = computed(() => (
  clamped.value >= props.goodThreshold ? 'var(--hs-green)' : 'var(--hs-amber)'
));
</script>

<template>
  <div
    class="hs-ring"
    role="img"
    :aria-label="`Health score ${clamped} out of 100`"
  >
    <svg width="176" height="176" viewBox="0 0 176 176" aria-hidden="true">
      <circle
        cx="88"
        cy="88"
        r="76"
        fill="none"
        stroke="var(--hs-track)"
        stroke-width="14"
      />
      <circle
        class="hs-ring__progress"
        cx="88"
        cy="88"
        r="76"
        fill="none"
        :stroke="stroke"
        stroke-width="14"
        stroke-linecap="round"
        transform="rotate(-90 88 88)"
        :stroke-dasharray="dash"
      />
    </svg>
    <div class="hs-ring__center">
      <span class="hs-ring__score">{{ clamped }}</span>
      <span class="hs-ring__label">out of 100</span>
    </div>
  </div>
</template>

<style scoped>
.hs-ring {
  position: relative;
  width: 176px;
  height: 176px;
  flex-shrink: 0;
}

.hs-ring__center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.hs-ring__score {
  font-family: 'Fraunces', serif;
  font-weight: 600;
  font-size: 56px;
  line-height: 1;
  color: var(--hs-ink);
}

.hs-ring__label {
  font-size: 13px;
  color: var(--hs-ink-3);
  font-family: 'DM Sans', sans-serif;
}

@media (prefers-reduced-motion: no-preference) {
  .hs-ring__progress {
    transition: stroke-dasharray 600ms ease;
  }
}

@media (max-width: 640px) {
  .hs-ring {
    width: 144px;
    height: 144px;
  }

  .hs-ring svg {
    width: 144px;
    height: 144px;
  }

  .hs-ring__score {
    font-size: 44px;
  }
}
</style>
