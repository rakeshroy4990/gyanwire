<script setup>
defineProps({
  modelValue: { type: String, default: '' },
  items: { type: Array, default: () => [] },
});

defineEmits(['update:modelValue']);
</script>

<template>
  <nav class="ks" aria-label="Overview sections">
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      :class="{ 'is-on': item.key === modelValue }"
      @click="$emit('update:modelValue', item.key)"
    >{{ item.label }}</button>
  </nav>
</template>

<style scoped>
.ks { display: flex; gap: 18px; overflow-x: auto; scrollbar-width: none; padding: 10px 0 2px; min-height: 44px; box-sizing: border-box; }
.ks::-webkit-scrollbar { display: none; }
.ks button { border: 0; background: transparent; color: inherit; font: inherit; font-size: var(--kite-body-sm); opacity: .8; cursor: pointer; height: 32px; padding: 0; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.ks button.is-on { opacity: 1; font-weight: 600; }
.ks button.is-on::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--accent, #e0a526); }
.ks button:focus-visible { outline: 2px solid var(--accent, #e0a526); outline-offset: 2px; }
</style>
