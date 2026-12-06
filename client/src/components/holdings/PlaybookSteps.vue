<script setup>
import { callTone } from './tone.js';

defineProps({
  steps: { type: Array, default: () => [] },
  money: { type: Function, required: true },
});

const actions = { BUY: 'Consider buying', SELL: 'Consider selling', WAIT: 'Wait', CHECK: 'Check' };

function triggerText(trigger) {
  if (!trigger) return '';
  if (trigger.type === 'now') return 'Now';
  if (trigger.type === 'date') return trigger.value || '';
  if (trigger.type === 'price<=') return `At or under ₹${trigger.value}`;
  if (trigger.type === 'price>=') return `At or above ₹${trigger.value}`;
  return trigger.value || trigger.type;
}
</script>

<template>
  <ol class="play-steps">
    <li v-for="step in steps" :key="step.n" :class="callTone(step.action)">
      <p>
        <strong>{{ actions[step.action] || step.action }}</strong>
        <template v-if="step.qty != null"> {{ step.qty }} shares<span v-if="step.approxValue != null"> · {{ money(step.approxValue) }}</span></template>
        · {{ triggerText(step.trigger) }}
        <span v-if="step.window"> · {{ step.window }}</span>
      </p>
      <p>{{ step.why }}</p>
      <p class="play-quiet">Cancel if: {{ step.cancelIf }}</p>
      <p v-if="step.taxNote" class="play-quiet">{{ step.taxNote }}</p>
    </li>
  </ol>
</template>
