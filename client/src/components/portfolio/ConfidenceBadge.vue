<script setup>
defineProps({
  confidence: { type: Object, default: null },
});
</script>

<template>
  <p v-if="confidence" class="portfolio-confidence" :class="`is-${confidence.level.toLowerCase()}`">
    <span>Confidence {{ confidence.level }}</span>
    <span>{{ confidence.reason }}</span>
  </p>
</template>
