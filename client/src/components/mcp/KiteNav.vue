<script setup>
defineProps({
  asset: { type: String, default: 'shares' },
  section: { type: String, default: '' },
  assets: { type: Array, default: () => [] },
  sections: { type: Array, default: () => [] },
});

defineEmits(['update:asset', 'update:section']);
</script>

<template>
  <nav class="kn" aria-label="Kite navigation">
    <div class="kn__seg" role="tablist" aria-label="Asset type">
      <button
        v-for="a in assets"
        :key="a.key"
        class="category"
        role="tab"
        type="button"
        :aria-selected="a.key === asset"
        :class="{ 'is-active': a.key === asset }"
        @click="$emit('update:asset', a.key)"
      >{{ a.label }}</button>
    </div>
    <span class="kn__divider" aria-hidden="true"></span>
    <div class="kn__tabs" role="tablist" aria-label="Section">
      <button
        v-for="s in sections"
        :key="s.key"
        role="tab"
        type="button"
        :aria-selected="s.key === section"
        :class="{ 'is-on': s.key === section }"
        @click="$emit('update:section', s.key)"
      >{{ s.label }}</button>
    </div>
  </nav>
</template>

<style scoped>
.kn {
  display: flex;
  align-items: center;
  gap: 16px;
  overflow-x: auto;
  scrollbar-width: none;
  border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  padding-bottom: 0;
}
.kn::-webkit-scrollbar { display: none; }

/* Same category chips as before the redesign — fixed equal width, no jump. */
.kn__seg {
  display: flex;
  flex: none;
  gap: 0.45rem;
  margin-bottom: 8px;
}
.kn__seg :deep(.category) {
  box-sizing: border-box;
  width: 8.75rem;
  min-width: 8.75rem;
  max-width: 8.75rem;
  height: 30px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  white-space: nowrap;
  font-weight: 550;
}
.kn__seg :deep(.category.is-active) {
  /* Override global .category.is-active font-weight: 650 so selection never resizes. */
  font-weight: 550;
}

.kn__divider {
  width: 1px;
  height: 22px;
  background: color-mix(in srgb, currentColor 14%, transparent);
  margin-bottom: 8px;
  flex: none;
}
.kn__tabs {
  display: flex;
  gap: 22px;
  flex: none;
}
.kn__tabs button {
  position: relative;
  height: var(--kite-control-h);
  padding: 0 2px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  opacity: 0.8;
}
.kn__tabs button.is-on {
  opacity: 1;
}
.kn__tabs button.is-on::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: var(--accent, #e0a526);
  border-radius: 2px;
}
.kn button:focus-visible {
  outline: 2px solid var(--accent, #e0a526);
  outline-offset: 2px;
}

@media (max-width: 1023px) {
  .kn {
    flex-direction: column;
    align-items: stretch;
    gap: 0.35rem;
    overflow: visible;
  }
  .kn__seg {
    width: 100%;
    margin-bottom: 0;
  }
  .kn__seg :deep(.category) {
    flex: 1 1 0;
    width: auto;
    min-width: 0;
    max-width: none;
    height: 2.75rem;
  }
  .kn__divider {
    display: none;
  }
  .kn__tabs {
    flex-wrap: wrap;
    gap: 0.15rem 1rem;
    width: 100%;
  }
  .kn__tabs button {
    min-height: 2.75rem;
    min-width: 2.75rem;
    height: auto;
    padding: 0.35rem 0.2rem;
  }
}
</style>
