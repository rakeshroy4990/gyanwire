<script setup>
import { computed } from 'vue';
import { THRESHOLDS as T } from '../../services/portfolio/thresholds.js';

const props = defineProps({
  broker: { type: String, default: 'Broker' },
  syncedAt: { type: String, default: '' },
  busy: { type: Boolean, default: false },
  showRefresh: { type: Boolean, default: false },
  showDisconnect: { type: Boolean, default: false },
});

defineEmits(['refresh', 'disconnect']);

const when = computed(() => {
  if (!props.syncedAt) return '';
  const date = new Date(props.syncedAt);
  if (Number.isNaN(date.getTime())) return props.syncedAt;
  const clock = date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - day.getTime()) / (24 * 60 * 60 * 1000));
  return diff === 1 ? `yesterday, ${clock}` : clock;
});

const stale = computed(() => {
  if (!props.syncedAt) return false;
  const date = new Date(props.syncedAt);
  if (Number.isNaN(date.getTime())) return false;
  return Date.now() - date.getTime() > T.SYNC_STALE_HOURS * 60 * 60 * 1000;
});
</script>

<template>
  <p class="portfolio-sync">
    <span>{{ broker }}</span>
    <span v-if="when">Synced {{ when }}</span>
    <span v-if="stale">Refresh for a newer copy.</span>
    <button v-if="showRefresh" type="button" :disabled="busy" @click="$emit('refresh')">
      {{ busy ? 'Refreshing…' : 'Refresh' }}
    </button>
    <button
      v-if="showDisconnect"
      type="button"
      class="portfolio-sync__link"
      :disabled="busy"
      @click="$emit('disconnect')"
    >
      Disconnect
    </button>
  </p>
</template>
