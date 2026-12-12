<script setup>
defineProps({
  gate: { type: Object, required: true },
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['retry']);
</script>

<template>
  <section class="no-opportunity">
    <h2>No strong opportunity in this news</h2>
    <p>{{ gate.reason }}</p>
    <p class="no-opportunity__note">
      No daily idea credit was charged, and we’ve marked this story as skipped on your news feed.
    </p>
    <div v-if="gate.suggestions?.length">
      <p class="idea-card__label">News that usually works</p>
      <ul>
        <li v-for="suggestion in gate.suggestions" :key="suggestion">{{ suggestion }}</li>
      </ul>
    </div>
    <div class="no-opportunity__actions">
      <RouterLink class="btn btn--primary" :to="{ name: 'research' }">Pick another story</RouterLink>
      <button type="button" class="btn btn--ghost" :disabled="loading" @click="emit('retry')">
        Re-check story
      </button>
    </div>
  </section>
</template>
