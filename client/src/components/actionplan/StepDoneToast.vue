<script setup>
import { ref } from 'vue';
import { CircleCheck } from '@lucide/vue';
import { formatMinutes } from '../../utils/planView.js';

const props = defineProps({
  title: { type: String, default: 'Step done' },
  detail: { type: String, default: '' },
  minuteOptions: { type: Array, default: () => [] },
  onUndo: { type: Function, required: true },
  onMinutes: { type: Function, required: true },
});

const saved = ref(0);

async function pick(minutes) {
  saved.value = minutes;
  await props.onMinutes(minutes);
}
</script>

<template>
  <div class="step-toast" role="status">
    <CircleCheck class="ui-icon step-toast__icon" aria-hidden="true" />
    <div class="step-toast__body">
      <p class="step-toast__title">{{ title }}</p>
      <p v-if="detail" class="step-toast__detail">{{ detail }}</p>
      <div v-if="minuteOptions.length" class="step-toast__chips" role="group" aria-label="How long did it take?">
        <span class="step-toast__ask">{{ saved ? 'Thanks, saved.' : 'Took about' }}</span>
        <template v-if="!saved">
          <button
            v-for="min in minuteOptions"
            :key="min"
            type="button"
            class="step-toast__chip"
            @click="pick(min)"
          >{{ formatMinutes(min) }}</button>
        </template>
      </div>
    </div>
    <button type="button" class="step-toast__undo" @click="onUndo()">Undo</button>
  </div>
</template>
