<script setup>
defineProps({
  items: { type: Array, default: () => [] },
});
</script>

<template>
  <p class="meta-line">
    <template v-for="(item, i) in items" :key="i">
      <span
        v-if="item && (item.text || item.icon)"
        class="meta-line__item"
        :class="{ 'meta-line__item--accent': item.accent }"
        :title="item.title || undefined"
      >
        <component :is="item.icon" v-if="item.icon" class="ui-icon" aria-hidden="true" />
        {{ item.text }}
      </span>
    </template>
  </p>
</template>
