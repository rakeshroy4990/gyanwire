<script setup>
defineProps({
  tag: { type: String, required: true },
  title: { type: String, required: true },
  body: { type: String, required: true },
  tagColor: { type: String, default: 'var(--hs-ink)' },
  clickable: { type: Boolean, default: false },
});

defineEmits(['open']);
</script>

<template>
  <button
    v-if="clickable"
    type="button"
    class="hs-step hs-step--button"
    @click="$emit('open', $event)"
  >
    <p class="hs-step__tag" :style="{ color: tagColor }">{{ tag }}</p>
    <strong class="hs-step__title">{{ title }}</strong>
    <p class="hs-step__body">{{ body }}</p>
    <span class="hs-step__cta">Review evidence →</span>
  </button>
  <article v-else class="hs-step">
    <p class="hs-step__tag" :style="{ color: tagColor }">{{ tag }}</p>
    <strong class="hs-step__title">{{ title }}</strong>
    <p class="hs-step__body">{{ body }}</p>
  </article>
</template>

<style scoped>
.hs-step {
  flex: 1;
  min-width: min(260px, 100%);
  min-height: 44px;
  background: var(--hs-card);
  border: 1px solid var(--hs-border);
  border-radius: 16px;
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-family: 'DM Sans', sans-serif;
  color: var(--hs-ink);
  text-align: left;
}

.hs-step--button {
  cursor: pointer;
  appearance: none;
  width: auto;
}

.hs-step--button:hover {
  border-color: var(--hs-green);
}

.hs-step--button:focus-visible {
  outline: 2px solid var(--hs-green);
  outline-offset: 2px;
}

.hs-step__tag {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
}

.hs-step__title {
  font-size: 17px;
  font-weight: 700;
}

.hs-step__body {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
  color: var(--hs-ink-2);
}

.hs-step__cta {
  margin-top: 4px;
  font-size: 14px;
  font-weight: 700;
  color: var(--hs-green);
}

@media (max-width: 640px) {
  .hs-step {
    min-width: 0;
    width: 100%;
    padding: 18px 16px;
  }
}
</style>
