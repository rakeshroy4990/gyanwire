<script setup>
defineProps({
  icon: { type: [Object, Function], default: null },
  title: { type: String, required: true },
  text: { type: String, default: '' },
});
</script>

<template>
  <div class="empty-state" role="status">
    <component :is="icon" v-if="icon" class="ui-icon empty-state__icon" aria-hidden="true" />
    <p class="empty-state__title">{{ title }}</p>
    <p v-if="text" class="empty-state__text">{{ text }}</p>
    <slot />
  </div>
</template>
