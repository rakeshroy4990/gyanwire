<script setup>
import { computed } from 'vue';

const props = defineProps({
  canvas: { type: Object, default: () => ({}) },
});

const BLOCKS = [
  { key: 'problem', label: 'Problem' },
  { key: 'buyer', label: 'Target Buyer' },
  { key: 'trigger', label: 'News Trigger' },
  { key: 'solution', label: 'Core Solution' },
  { key: 'channels', label: 'First Channels' },
  { key: 'pricing', label: 'Pricing Anchor' },
  { key: 'cost', label: 'Week-1 Cost' },
  { key: 'metric', label: 'Week-1 Pass Metric' },
  { key: 'killSignal', label: 'Kill Signal' },
];

const cells = computed(() => BLOCKS
  .map((b) => ({ ...b, value: props.canvas?.[b.key] || '' }))
  .filter((b) => b.value));
</script>

<template>
  <section v-if="cells.length" class="lean-canvas" aria-label="9-block Lean Canvas">
    <h2 class="blueprint-sec__h">9-Block Lean Canvas</h2>
    <dl class="lean-canvas__grid">
      <div
        v-for="cell in cells"
        :key="cell.key"
        class="lean-canvas__cell"
        :class="{ 'lean-canvas__cell--risk': cell.key === 'killSignal', 'lean-canvas__cell--metric': cell.key === 'metric' }"
      >
        <dt>{{ cell.label }}</dt>
        <dd>{{ cell.value }}</dd>
      </div>
    </dl>
  </section>
</template>
